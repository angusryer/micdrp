// bend.h — a tone whose pitch moves while it sounds (INV-NOTES-274).
//
// A sung note that scoops, falls or slides is one sound whose pitch travels,
// not a run of tones: each new tone would restart its envelope and click.
// So the path rides on the scheduled note and the voice follows it, turning
// its phase faster or slower without ever starting again.
//
// Fixed size, because a ScheduledNote crosses to the audio thread by value
// through the mailbox and nothing there may allocate. Six points is what the
// reading keeps (MAX_BEND_POINTS in packages/logic/src/bendPath.ts).
//
// Header-only so every build that already compiles synth.cpp gets it with no
// change to what it compiles.

#ifndef MICDRP_DSP_BEND_H
#define MICDRP_DSP_BEND_H

#include <cmath>
#include <cstddef>
#include <cstdint>

namespace micdrp {

inline constexpr std::size_t kMaxBendPoints = 6;

/// One point on a path: frames after the note's start, and semitones off it.
struct BendPoint {
  std::int32_t offsetFrames = 0;
  float semitones = 0.0f;
};

/// A note's pitch path. Empty (count 0) for a tone that holds its pitch.
struct BendPath {
  std::uint8_t count = 0;
  BendPoint points[kMaxBendPoints];
};

/// Semitones off the note at `offset` frames in: held before the first point
/// and after the last, straight between them.
inline float bendSemitonesAt(const BendPath& path, std::int64_t offset) {
  if (path.count == 0) {
    return 0.0f;
  }
  const BendPoint* p = path.points;
  if (offset <= p[0].offsetFrames) {
    return p[0].semitones;
  }
  for (std::size_t i = 1; i < path.count; ++i) {
    if (offset <= p[i].offsetFrames) {
      const double span = static_cast<double>(p[i].offsetFrames - p[i - 1].offsetFrames);
      const double t = span > 0.0 ? (offset - p[i - 1].offsetFrames) / span : 1.0;
      return p[i - 1].semitones + static_cast<float>(t) * (p[i].semitones - p[i - 1].semitones);
    }
  }
  return p[path.count - 1].semitones;
}

/// How much faster than the held pitch a voice turns at `offset` frames in.
inline float bendRatioAt(const BendPath& path, std::int64_t offset) {
  return path.count == 0 ? 1.0f : std::exp2(bendSemitonesAt(path, offset) / 12.0f);
}

}  // namespace micdrp

#endif  // MICDRP_DSP_BEND_H
