#import "WaveMeter.h"
#import "StreamEQ.h"
#import <MediaToolbox/MediaToolbox.h>
#import <os/lock.h>

typedef struct {
    os_unfair_lock lock;
    AudioStreamBasicDescription format;
    double hz[WaveBands], db[WaveBands];
    WaveCurve pending;
    bool changed;
    float mono[4096];
    unsigned cursor;
} WaveWindow;

@implementation WaveMeter {
    WaveWindow _window;
    WaveStreamEQ _eq;
}

- (void)configureBands:(NSArray<NSNumber *> *)bands gains:(NSArray<NSNumber *> *)gains {
    if (bands.count != WaveBands || gains.count != WaveBands) return;
    double hz[WaveBands], db[WaveBands];
    for (unsigned i = 0; i < WaveBands; ++i) {
        hz[i] = bands[i].doubleValue;
        db[i] = gains[i].doubleValue;
    }
    os_unfair_lock_lock(&_window.lock);
    if (memcmp(_window.db, db, sizeof(db)) || memcmp(_window.hz, hz, sizeof(hz))) {
        memcpy(_window.hz, hz, sizeof(hz));
        memcpy(_window.db, db, sizeof(db));
        _window.pending = waveCurve(_window.format.mSampleRate, hz, db);
        _window.changed = true;
    }
    os_unfair_lock_unlock(&_window.lock);
}

static void initializeTap(MTAudioProcessingTapRef tap, void *client, void **storage) {
    *storage = (void *)CFRetain((CFTypeRef)client);
}
static void releaseTap(MTAudioProcessingTapRef tap) {
    CFRelease(MTAudioProcessingTapGetStorage(tap));
}
static void prepareTap(MTAudioProcessingTapRef tap, CMItemCount count, const AudioStreamBasicDescription *format) {
    __unsafe_unretained WaveMeter *meter = (__bridge WaveMeter *)MTAudioProcessingTapGetStorage(tap);
    WaveWindow *state = &meter->_window;
    os_unfair_lock_lock(&state->lock);
    state->format = *format;
    waveEQStart(&meter->_eq, format->mSampleRate, waveCurve(format->mSampleRate, state->hz, state->db));
    state->changed = false;
    memset(state->mono, 0, sizeof(state->mono));
    state->cursor = 0;
    os_unfair_lock_unlock(&state->lock);
}
static void processTap(MTAudioProcessingTapRef tap, CMItemCount count, MTAudioProcessingTapFlags flags,
                       AudioBufferList *audio, CMItemCount *produced, MTAudioProcessingTapFlags *outFlags) {
    *produced = 0;
    if (MTAudioProcessingTapGetSourceAudio(tap, count, audio, outFlags, NULL, produced) != noErr) {
        *produced = 0;
        return;
    }
    if (*produced <= 0 || !audio->mNumberBuffers) return;
    __unsafe_unretained WaveMeter *meter = (__bridge WaveMeter *)MTAudioProcessingTapGetStorage(tap);
    WaveWindow *state = &meter->_window;
    AudioStreamBasicDescription f = state->format;
    BOOL floats = (f.mFormatFlags & kAudioFormatFlagIsFloat) && f.mBitsPerChannel == 32;
    BOOL shorts = (f.mFormatFlags & kAudioFormatFlagIsSignedInteger) && f.mBitsPerChannel == 16;
    if (f.mFormatID != kAudioFormatLinearPCM || (!floats && !shorts) ||
        (f.mFormatFlags & kAudioFormatFlagIsBigEndian)) return;
    unsigned bytes = floats ? sizeof(float) : sizeof(int16_t);
    unsigned stride = f.mBytesPerFrame / bytes;
    if (!stride || stride * bytes != f.mBytesPerFrame) return;
    void *channels[WaveMaxChannels];
    unsigned n = 0;
    for (unsigned j = 0; j < audio->mNumberBuffers; ++j) {
        AudioBuffer b = audio->mBuffers[j];
        if (!b.mData || *produced > b.mDataByteSize / f.mBytesPerFrame ||
            b.mNumberChannels > stride || b.mNumberChannels > WaveMaxChannels - n) return;
        for (unsigned k = 0; k < b.mNumberChannels; ++k)
            channels[n++] = (char *)b.mData + k * bytes;
    }
    if (!n || n != f.mChannelsPerFrame) return;
    // The render thread never waits for the UI. A busy slider defers a new
    // curve by one block, without interrupting the current filter or audio.
    WaveStreamEQ *eq = &meter->_eq;
    bool restart = (*outFlags & kMTAudioProcessingTapFlag_StartOfStream) != 0;
    if (restart) waveEQReset(eq);
    if (!eq->remaining && os_unfair_lock_trylock(&state->lock)) {
        if (state->changed) {
            waveEQChange(eq, state->pending);
            state->changed = false;
        }
        os_unfair_lock_unlock(&state->lock);
    }
    waveEQRender(eq, channels, n, stride, (size_t)*produced, floats);
    if (!os_unfair_lock_trylock(&state->lock)) return;
    if (restart) memset(state->mono, 0, sizeof(state->mono));
    for (CMItemCount i = MAX(0, *produced - 4096); i < *produced; ++i) {
        float sum = 0;
        for (unsigned j = 0; j < n; ++j)
            sum += floats ? ((float *)channels[j])[i * stride] : ((int16_t *)channels[j])[i * stride] / 32768.f;
        state->mono[state->cursor++ & 4095] = sum/n;
    }
    os_unfair_lock_unlock(&state->lock);
}
- (AVAudioMix *)mixForTrack:(AVAssetTrack *)track {
    MTAudioProcessingTapCallbacks callbacks = {kMTAudioProcessingTapCallbacksVersion_0,
        (__bridge void *)self,initializeTap,releaseTap,prepareTap,NULL,processTap};
    MTAudioProcessingTapRef tap = NULL;
    if (MTAudioProcessingTapCreate(kCFAllocatorDefault, &callbacks,
        kMTAudioProcessingTapCreationFlag_PreEffects, &tap) != noErr) return nil;
    AVMutableAudioMixInputParameters *input = [AVMutableAudioMixInputParameters audioMixInputParametersWithTrack:track];
    input.audioTapProcessor = tap;
    CFRelease(tap);
    AVMutableAudioMix *mix = [AVMutableAudioMix audioMix];
    mix.inputParameters = @[input];
    return mix;
}
- (double)sampleRate {
    os_unfair_lock_lock(&_window.lock);
    double rate = _window.format.mSampleRate;
    os_unfair_lock_unlock(&_window.lock);
    return rate;
}
- (NSData *)samples {
    float window[4096];
    os_unfair_lock_lock(&_window.lock);
    for (unsigned i = 0; i < 4096; i++) window[i] = _window.mono[(_window.cursor+i)&4095];
    os_unfair_lock_unlock(&_window.lock);
    return [NSData dataWithBytes:window length:sizeof(window)];
}
@end
