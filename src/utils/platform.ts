// Which system Orfeo runs on, for what differs between them
export const IS_LINUX = navigator.userAgent.includes('Linux')
export const IS_WINDOWS = navigator.userAgent.includes('Windows')
export const IS_MAC = navigator.userAgent.includes('Macintosh')

// Native engine (beta): Windows (WASAPI), Linux (CPAL: PulseAudio/PipeWire, ALSA or
// JACK) and macOS (CPAL: CoreAudio; experimental, not yet heard on a real Mac)
export const NATIVE_AVAILABLE = IS_LINUX || IS_WINDOWS || IS_MAC

// Native's Low latency mode is Off/On on macOS and Linux, where it only asks for a
// smaller sound buffer; on Windows it's Shared/Exclusive, taking the card for itself
export const LOW_LATENCY_ON_OFF = !IS_WINDOWS
