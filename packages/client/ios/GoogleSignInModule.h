//
//  GoogleSignInModule.h
//  micdrp
//
//  Sign in with Google for the account domain. The interface is declared once
//  in src/specs/NativeGoogleSignIn.ts; codegen derives NativeGoogleSignInSpec.
//

#ifndef GoogleSignInModule_h
#define GoogleSignInModule_h

#import <AppSpecs/AppSpecs.h>

@interface GoogleSignInModule : NativeGoogleSignInSpecBase <NativeGoogleSignInSpec>

@end

#endif /* GoogleSignInModule_h */
