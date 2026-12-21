#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN
// Keep the WebKit SDK overlay out of the Swift runtime dependency list.
@interface WaveScript : NSObject
@property(nonatomic, readonly) BOOL ready;
@property(nonatomic, copy, nullable) void (^received)(NSString *);
@property(nonatomic, copy, nullable) void (^terminated)(void);
- (void)start;
- (void)send:(NSDictionary *)arguments completion:(void (^)(BOOL))completion;
- (void)close;
@end
NS_ASSUME_NONNULL_END
