#import <AVFoundation/AVFoundation.h>

// One tap per AVPlayerItem processes PCM in place and publishes the resulting spectrum.
NS_ASSUME_NONNULL_BEGIN
@interface WaveMeter : NSObject
- (nullable AVAudioMix *)mixForTrack:(AVAssetTrack *)track NS_SWIFT_NAME(mix(for:));
- (void)configureBands:(NSArray<NSNumber *> *)bands gains:(NSArray<NSNumber *> *)gains
    NS_SWIFT_NAME(configure(bands:gains:));
@property(nonatomic, readonly) NSData *samples;
@property(nonatomic, readonly) double sampleRate;
@end
NS_ASSUME_NONNULL_END
