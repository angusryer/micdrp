// synth_commands.cpp — see synth_commands.h.

#include "synth_commands.h"

#include <cmath>

namespace micdrp {

Bus busFromIndex(double index) {
  const int i = static_cast<int>(index);
  return (i >= 0 && i < kMaxBuses) ? static_cast<Bus>(i) : Bus::Melody;
}

std::int64_t samplesFromMs(double ms, double sampleRateHz) {
  const double rate = sampleRateHz > 0.0 ? sampleRateHz : 48000.0;
  return static_cast<std::int64_t>(std::llround(ms * rate / 1000.0));
}

bool postSchedule(SynthMailbox& mailbox, double busIndex, double frequencyHz,
                  double startMs, double endMs, double sampleRateHz) {
  SynthCommand c;
  c.kind = SynthCommand::Kind::Schedule;
  c.note = ScheduledNote{busFromIndex(busIndex),
                         static_cast<float>(frequencyHz),
                         samplesFromMs(startMs, sampleRateHz),
                         samplesFromMs(endMs, sampleRateHz)};
  return mailbox.post(c);
}

bool postScheduleBent(SynthMailbox& mailbox, double busIndex, double frequencyHz,
                      double startMs, double endMs, const double* atMs,
                      const double* semitones, std::size_t count,
                      double sampleRateHz) {
  SynthCommand c;
  c.kind = SynthCommand::Kind::Schedule;
  c.note = ScheduledNote{busFromIndex(busIndex),
                         static_cast<float>(frequencyHz),
                         samplesFromMs(startMs, sampleRateHz),
                         samplesFromMs(endMs, sampleRateHz)};
  const std::size_t kept = count < kMaxBendPoints ? count : kMaxBendPoints;
  for (std::size_t i = 0; i < kept; ++i) {
    const std::int64_t offset =
        samplesFromMs(atMs[i], sampleRateHz) - c.note.startSample;
    c.note.bend.points[i].offsetFrames =
        static_cast<std::int32_t>(offset < 0 ? 0 : offset);
    c.note.bend.points[i].semitones = static_cast<float>(semitones[i]);
  }
  c.note.bend.count = static_cast<std::uint8_t>(kept);
  return mailbox.post(c);
}

bool postScheduleSample(SynthMailbox& mailbox, double busIndex, double slot,
                        double fromMs, double startMs, double endMs,
                        double sampleRateHz) {
  SynthCommand c;
  c.kind = SynthCommand::Kind::Schedule;
  c.note.bus = busFromIndex(busIndex);
  c.note.sampleSlot = static_cast<int>(slot);
  c.note.sourceFrame = samplesFromMs(fromMs, sampleRateHz);
  c.note.startSample = samplesFromMs(startMs, sampleRateHz);
  c.note.endSample = samplesFromMs(endMs, sampleRateHz);
  return mailbox.post(c);
}

bool postSetSample(SynthMailbox& mailbox, double slot, const SampleData& audio) {
  SynthCommand c;
  c.kind = SynthCommand::Kind::SetSample;
  c.sampleSlot = static_cast<int>(slot);
  c.sample = audio;
  return mailbox.post(c);
}

bool postBusLevel(SynthMailbox& mailbox, double busIndex, double level) {
  SynthCommand c;
  c.kind = SynthCommand::Kind::SetBusLevel;
  c.bus = busFromIndex(busIndex);
  c.level = static_cast<float>(level);
  return mailbox.post(c);
}

bool postBusWave(SynthMailbox& mailbox, double busIndex, double wave) {
  const int i = static_cast<int>(wave);
  SynthCommand c;
  c.kind = SynthCommand::Kind::SetBusWave;
  c.bus = busFromIndex(busIndex);
  c.wave = (i >= static_cast<int>(Wave::Sine) &&
            i <= static_cast<int>(Wave::Noise))
               ? static_cast<Wave>(i)
               : Wave::Sine;
  return mailbox.post(c);
}

bool postStartTransport(SynthMailbox& mailbox, double fromMs, double startMs,
                        double endMs, double sampleRateHz) {
  SynthCommand c;
  c.kind = SynthCommand::Kind::StartTransport;
  c.note.sourceFrame = samplesFromMs(fromMs, sampleRateHz);
  c.note.startSample = samplesFromMs(startMs, sampleRateHz);
  c.note.endSample = samplesFromMs(endMs, sampleRateHz);
  return mailbox.post(c);
}

bool postStopTransport(SynthMailbox& mailbox) {
  SynthCommand c;
  c.kind = SynthCommand::Kind::StopTransport;
  return mailbox.post(c);
}

bool postClearBus(SynthMailbox& mailbox, double busIndex) {
  SynthCommand c;
  c.kind = SynthCommand::Kind::ClearBus;
  c.bus = busFromIndex(busIndex);
  return mailbox.post(c);
}

bool postClearAll(SynthMailbox& mailbox) {
  SynthCommand c;
  c.kind = SynthCommand::Kind::ClearAll;
  return mailbox.post(c);
}

}  // namespace micdrp
