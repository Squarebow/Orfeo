// Which system Orfeo runs on, for what differs between them
export const IS_LINUX = navigator.userAgent.includes('Linux')

// Native engine (beta): Windows (WASAPI) and Linux (CPAL: PulseAudio/PipeWire, ALSA or JACK)
export const NATIVE_AVAILABLE = IS_LINUX || navigator.userAgent.includes('Windows')
