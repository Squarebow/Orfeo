//! macOS: what CoreAudio knows about the default output and CPAL doesn't tell.

use objc2_core_audio::{
    kAudioDevicePropertyNominalSampleRate, kAudioDevicePropertyStreams, kAudioHardwarePropertyDefaultOutputDevice,
    kAudioObjectPropertyElementMain, kAudioObjectPropertyScopeGlobal, kAudioObjectPropertyScopeOutput, kAudioObjectSystemObject,
    kAudioStreamPropertyLatency, AudioObjectGetPropertyData, AudioObjectID, AudioObjectPropertyAddress,
};
use std::ptr::{null, NonNull};

/// Reads as many `T` as fit in `out`; how many came back, or None on an error
fn read<T: Copy>(object: AudioObjectID, selector: u32, scope: u32, out: &mut [T]) -> Option<usize> {
    let address = AudioObjectPropertyAddress { mSelector: selector, mScope: scope, mElement: kAudioObjectPropertyElementMain };
    let mut size = std::mem::size_of_val(out) as u32;
    let status = unsafe {
        AudioObjectGetPropertyData(object, NonNull::from(&address), 0, null(), NonNull::from(&mut size), NonNull::from(out).cast())
    };
    (status == 0).then_some(size as usize / std::mem::size_of::<T>())
}

/// Seconds the default output's own stream adds after the device: on a MacBook's
/// speakers about 20 ms. CPAL counts the buffer, the device and the safety
/// offset, but not this, so the delay shown was too short. 0 when unknown.
pub(crate) fn stream_latency_sec() -> f64 {
    let latency = || {
        let mut device = [0 as AudioObjectID];
        read(kAudioObjectSystemObject as AudioObjectID, kAudioHardwarePropertyDefaultOutputDevice, kAudioObjectPropertyScopeGlobal, &mut device)?;
        let mut rate = [0f64];
        read(device[0], kAudioDevicePropertyNominalSampleRate, kAudioObjectPropertyScopeGlobal, &mut rate)?;
        // the first stream carries the first two channels, the ones Orfeo plays
        let mut streams = [0 as AudioObjectID; 16];
        if read(device[0], kAudioDevicePropertyStreams, kAudioObjectPropertyScopeOutput, &mut streams)? == 0 { return None }
        let mut frames = [0u32];
        read(streams[0], kAudioStreamPropertyLatency, kAudioObjectPropertyScopeGlobal, &mut frames)?;
        (rate[0] > 0.0).then(|| frames[0] as f64 / rate[0])
    };
    latency().filter(|s| *s < 2.0).unwrap_or(0.0)
}
