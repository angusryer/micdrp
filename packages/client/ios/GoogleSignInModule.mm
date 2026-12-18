//
//  GoogleSignInModule.mm
//  micdrp
//
//  Google's OAuth code flow with PKCE, as an installed iOS client, in the
//  system authentication sheet. Hands back the ID token with the nonce it was
//  issued against. The backend, not this file, decides whether to believe it
//  (INV-ACCOUNT-028): nothing here is trusted beyond carrying the token.
//

#import "GoogleSignInModule.h"

#import <AuthenticationServices/AuthenticationServices.h>
#import <CommonCrypto/CommonDigest.h>
#import <Security/SecRandom.h>

static NSString *const kAuthorize = @"https://accounts.google.com/o/oauth2/v2/auth";
static NSString *const kToken = @"https://oauth2.googleapis.com/token";

@interface GoogleSignInModule () <ASWebAuthenticationPresentationContextProviding>
@property (nonatomic, strong) ASWebAuthenticationSession *session;
@end

static NSData *RandomBytes(void)
{
  NSMutableData *data = [NSMutableData dataWithLength:32];
  if (SecRandomCopyBytes(kSecRandomDefault, data.length, data.mutableBytes) != errSecSuccess) {
    return nil;
  }
  return data;
}

static NSString *Hex(NSData *data)
{
  const unsigned char *bytes = (const unsigned char *)data.bytes;
  NSMutableString *out = [NSMutableString stringWithCapacity:data.length * 2];
  for (NSUInteger i = 0; i < data.length; i++) {
    [out appendFormat:@"%02x", bytes[i]];
  }
  return out;
}

static NSString *Base64Url(NSData *data)
{
  NSString *text = [data base64EncodedStringWithOptions:0];
  text = [text stringByReplacingOccurrencesOfString:@"+" withString:@"-"];
  text = [text stringByReplacingOccurrencesOfString:@"/" withString:@"_"];
  return [text stringByReplacingOccurrencesOfString:@"=" withString:@""];
}

static NSData *Sha256(NSString *text)
{
  NSData *data = [text dataUsingEncoding:NSUTF8StringEncoding];
  NSMutableData *digest = [NSMutableData dataWithLength:CC_SHA256_DIGEST_LENGTH];
  CC_SHA256(data.bytes, (CC_LONG)data.length, (unsigned char *)digest.mutableBytes);
  return digest;
}

/** `123-abc.apps.googleusercontent.com` → `com.googleusercontent.apps.123-abc`. */
static NSString *ReversedScheme(NSString *clientId)
{
  NSArray *parts = [clientId componentsSeparatedByString:@"."];
  return [parts.reverseObjectEnumerator.allObjects componentsJoinedByString:@"."];
}

static NSString *QueryValue(NSURL *url, NSString *name)
{
  NSURLComponents *components = [NSURLComponents componentsWithURL:url resolvingAgainstBaseURL:NO];
  for (NSURLQueryItem *item in components.queryItems) {
    if ([item.name isEqualToString:name]) return item.value;
  }
  return nil;
}

static NSString *FormBody(NSDictionary<NSString *, NSString *> *fields)
{
  NSMutableCharacterSet *allowed = [NSCharacterSet.alphanumericCharacterSet mutableCopy];
  [allowed addCharactersInString:@"-._~"];
  NSMutableArray *pairs = [NSMutableArray array];
  [fields enumerateKeysAndObjectsUsingBlock:^(NSString *key, NSString *value, BOOL *stop) {
    NSString *encoded = [value stringByAddingPercentEncodingWithAllowedCharacters:allowed];
    [pairs addObject:[NSString stringWithFormat:@"%@=%@", key, encoded]];
  }];
  return [pairs componentsJoinedByString:@"&"];
}

@implementation GoogleSignInModule

RCT_EXPORT_MODULE(NativeGoogleSignIn)

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

- (NSNumber *)isAvailable
{
  return @YES;
}

- (void)signIn:(NSString *)clientId resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  dispatch_async(dispatch_get_main_queue(), ^{
    NSData *verifierBytes = RandomBytes(), *nonceBytes = RandomBytes(), *stateBytes = RandomBytes();
    if (self.session != nil || clientId.length == 0 || !verifierBytes || !nonceBytes || !stateBytes) {
      reject(@"failed", @"Google sign-in could not start.", nil);
      return;
    }
    NSString *verifier = Base64Url(verifierBytes), *nonce = Hex(nonceBytes), *state = Hex(stateBytes);
    NSString *scheme = ReversedScheme(clientId);
    NSString *redirect = [scheme stringByAppendingString:@":/oauth2redirect"];
    NSURLComponents *url = [NSURLComponents componentsWithString:kAuthorize];
    url.queryItems = @[
      [NSURLQueryItem queryItemWithName:@"client_id" value:clientId],
      [NSURLQueryItem queryItemWithName:@"redirect_uri" value:redirect],
      [NSURLQueryItem queryItemWithName:@"response_type" value:@"code"],
      [NSURLQueryItem queryItemWithName:@"scope" value:@"openid email profile"],
      [NSURLQueryItem queryItemWithName:@"code_challenge" value:Base64Url(Sha256(verifier))],
      [NSURLQueryItem queryItemWithName:@"code_challenge_method" value:@"S256"],
      [NSURLQueryItem queryItemWithName:@"nonce" value:Hex(Sha256(nonce))],
      [NSURLQueryItem queryItemWithName:@"state" value:state],
      [NSURLQueryItem queryItemWithName:@"prompt" value:@"select_account"],
    ];
    NSDictionary *exchange = @{ @"client_id" : clientId, @"code_verifier" : verifier,
                                @"redirect_uri" : redirect, @"grant_type" : @"authorization_code" };
    self.session = [[ASWebAuthenticationSession alloc]
              initWithURL:url.URL
        callbackURLScheme:scheme
        completionHandler:^(NSURL *callback, NSError *error) {
          self.session = nil;
          [self handleCallback:callback error:error state:state nonce:nonce exchange:exchange
                       resolve:resolve reject:reject];
        }];
    self.session.presentationContextProvider = self;
    [self.session start];
  });
}

- (void)handleCallback:(NSURL *)callback error:(NSError *)error state:(NSString *)state
                 nonce:(NSString *)nonce exchange:(NSDictionary *)exchange
               resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  BOOL dismissed = error.code == ASWebAuthenticationSessionErrorCodeCanceledLogin
      || [QueryValue(callback, @"error") isEqualToString:@"access_denied"];
  if (dismissed) {
    reject(@"cancelled", @"The sign-in was cancelled.", error);
    return;
  }
  NSString *code = QueryValue(callback, @"code");
  if (error != nil || code == nil || ![QueryValue(callback, @"state") isEqualToString:state]) {
    reject(@"failed", error.localizedDescription ?: @"Google returned no sign-in.", error);
    return;
  }
  NSMutableDictionary *fields = [exchange mutableCopy];
  fields[@"code"] = code;
  NSMutableURLRequest *request = [NSMutableURLRequest requestWithURL:[NSURL URLWithString:kToken]];
  request.HTTPMethod = @"POST";
  [request setValue:@"application/x-www-form-urlencoded" forHTTPHeaderField:@"Content-Type"];
  request.HTTPBody = [FormBody(fields) dataUsingEncoding:NSUTF8StringEncoding];
  [[NSURLSession.sharedSession dataTaskWithRequest:request
                                 completionHandler:^(NSData *data, NSURLResponse *response, NSError *failure) {
    NSDictionary *json = data ? [NSJSONSerialization JSONObjectWithData:data options:0 error:nil] : nil;
    NSString *token = [json isKindOfClass:NSDictionary.class] ? json[@"id_token"] : nil;
    if ([token isKindOfClass:NSString.class]) {
      resolve(@{ @"identityToken" : token, @"nonce" : nonce });
    } else {
      reject(@"failed", failure.localizedDescription ?: @"Google returned no identity token.", failure);
    }
  }] resume];
}

- (ASPresentationAnchor)presentationAnchorForWebAuthenticationSession:(ASWebAuthenticationSession *)session
{
  for (UIScene *scene in UIApplication.sharedApplication.connectedScenes) {
    if (![scene isKindOfClass:UIWindowScene.class]) continue;
    for (UIWindow *window in ((UIWindowScene *)scene).windows) {
      if (window.isKeyWindow) return window;
    }
  }
  return UIApplication.sharedApplication.delegate.window;
}

- (std::shared_ptr<facebook::react::TurboModule>)
    getTurboModule:(const facebook::react::ObjCTurboModule::InitParams &)params
{
  return std::make_shared<facebook::react::NativeGoogleSignInSpecJSI>(params);
}

@end
