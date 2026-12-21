#import "ConnectScript.h"
#import <WebKit/WebKit.h>

@interface WaveReceiver : NSObject <WKScriptMessageHandler>
@property(nonatomic, weak) WaveScript *owner;
@end
@interface WaveScript () <WKNavigationDelegate>
@property(nonatomic, strong) WKWebView *web;
@property(nonatomic, strong) NSURL *page;
@property(nonatomic, readwrite) BOOL ready;
@end

@implementation WaveReceiver
- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message {
    WaveScript *owner = self.owner;
    if (owner.received && message.frameInfo.mainFrame && [owner.web.URL isEqual:owner.page] &&
        [message.body isKindOfClass:NSString.class]) owner.received(message.body);
}
@end

@implementation WaveScript
- (void)start {
    self.page = [NSBundle.mainBundle URLForResource:@"connect-peer" withExtension:@"html"];
    if (!self.page) { if (self.terminated) self.terminated(); return; }
    WKWebViewConfiguration *config = [WKWebViewConfiguration new];
    config.websiteDataStore = WKWebsiteDataStore.nonPersistentDataStore;
    WaveReceiver *receiver = [WaveReceiver new];
    receiver.owner = self;
    [config.userContentController addScriptMessageHandler:receiver name:@"wave"];
    self.web = [[WKWebView alloc] initWithFrame:CGRectZero configuration:config];
    self.web.navigationDelegate = self;
    [self.web loadFileURL:self.page allowingReadAccessToURL:self.page.URLByDeletingLastPathComponent];
}
- (void)webView:(WKWebView *)web decidePolicyForNavigationAction:(WKNavigationAction *)action
 decisionHandler:(void (^)(WKNavigationActionPolicy))handler {
    handler([action.request.URL isEqual:self.page] ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}
- (void)webView:(WKWebView *)web didFinishNavigation:(WKNavigation *)navigation {
    self.ready = [web.URL isEqual:self.page];
}
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)web {
    if (self.terminated) self.terminated();
}
- (void)send:(NSDictionary *)arguments completion:(void (^)(BOOL))completion {
    [self.web callAsyncJavaScript:@"waveRequest(id,path,token,limit); return true"
                     arguments:arguments inFrame:nil inContentWorld:WKContentWorld.pageWorld
             completionHandler:^(id value, NSError *error) { completion(error == nil); }];
}
- (void)close {
    self.ready = NO;
    self.received = nil;
    self.terminated = nil;
    [self.web evaluateJavaScript:@"waveClient?.close()" completionHandler:nil];
    [self.web.configuration.userContentController removeScriptMessageHandlerForName:@"wave"];
    [self.web stopLoading];
    self.web = nil;
}
@end
