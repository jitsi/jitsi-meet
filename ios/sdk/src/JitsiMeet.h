/*
 * Copyright @ 2017-present 8x8, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

@import UIKit;
@import Foundation;

#import <JitsiMeetSDK/JitsiMeetConferenceOptions.h>
#import <WebRTC/RTCVideoCapturer.h>
#import <WebRTC/RTCVideoFrame.h>

/**
 * Changes local camera frames before they are sent, e.g. to replace the background.
 * Called on the camera capture queue for every frame; return the frame to send.
 */
@protocol JitsiVideoFrameProcessor <NSObject>

- (RTCVideoFrame *_Nonnull)capturer:(RTCVideoCapturer *_Nonnull)capturer
               didCaptureVideoFrame:(RTCVideoFrame *_Nonnull)frame;

@end

// Matches RTCLoggingSeverity from RTCLogging.h
typedef NS_ENUM(NSInteger, WebRTCLoggingSeverity) {
  WebRTCLoggingSeverityVerbose,
  WebRTCLoggingSeverityInfo,
  WebRTCLoggingSeverityWarning,
  WebRTCLoggingSeverityError,
  WebRTCLoggingSeverityNone,
};

@interface JitsiMeet : NSObject

/**
 * Name for the conference NSUserActivity type. This is used when integrating with
 * SiriKit or Handoff, for example.
 */
@property (copy, nonatomic, nullable) NSString *conferenceActivityType;

/**
 * Custom URL scheme used for deep-linking.
 */
@property (copy, nonatomic, nullable) NSString *customUrlScheme;

/**
 * List of domains used for universal linking.
 */
@property (copy, nonatomic, nullable) NSArray<NSString *> *universalLinkDomains;

/**
 * Default conference options used for all conferences. These options will be merged
 * with those passed to JitsiMeetView.join when joining a conference.
 */
@property (nonatomic, nullable) JitsiMeetConferenceOptions *defaultConferenceOptions;

/**
 * Custom RTCAudioDevice implementation.
 * https://github.com/jitsi/webrtc/blob/M124/sdk/objc/components/audio/RTCAudioDevice.h
 * https://github.com/mstyura/RTCAudioDevice
 */
@property (nonatomic, strong, nullable) id rtcAudioDevice;

/**
 * Specify WebRTC logging severity.
 */
@property (nonatomic, assign) WebRTCLoggingSeverity webRtcLoggingSeverity;

#pragma mark - This class is a singleton

+ (instancetype _Nonnull)sharedInstance;

#pragma mark - Methods that the App delegate must call

-             (BOOL)application:(UIApplication *_Nonnull)application
  didFinishLaunchingWithOptions:(NSDictionary *_Nonnull)launchOptions;

-    (BOOL)application:(UIApplication *_Nonnull)application
  continueUserActivity:(NSUserActivity *_Nonnull)userActivity
    restorationHandler:(void (^_Nullable)(NSArray<id<UIUserActivityRestoring>> *_Nonnull))restorationHandler;

- (BOOL)application:(UIApplication *_Nonnull)app
            openURL:(NSURL *_Nonnull)url
            options:(NSDictionary<UIApplicationOpenURLOptionsKey,id> *_Nonnull)options;

- (UIInterfaceOrientationMask)application:(UIApplication *_Nonnull)application
  supportedInterfaceOrientationsForWindow:(UIWindow *_Nullable)window;

#pragma mark - Utility methods

- (void)instantiateReactNative;

- (void)destroyReactNative;

- (JitsiMeetConferenceOptions *_Nonnull)getInitialConferenceOptions;

- (BOOL)isCrashReportingDisabled;

/**
 * Shows the splash screen.
 */
- (void)showSplashScreen;

#pragma mark - Video effects

/**
 * Registers a processor under a name. Set the `nativeVideoEffect` config to that name (config
 * override at join, or `overwriteConfig` during the meeting) to apply it to the local front camera
 * track; `virtualBackground.disabled` on the server turns it off.
 *
 * Register before you set `nativeVideoEffect`: the SDK looks up the name only when the track, the
 * camera or the effect changes. If you set it first, set it to an empty string and then to the name
 * again. Do not register during such a change: react-native-webrtc reads the registry with no lock.
 * An unregistered processor keeps running until the next such change.
 * Set `nativeVideoEffect` to an empty string to stop the effect.
 */
- (void)registerVideoFrameProcessor:(id<JitsiVideoFrameProcessor> _Nonnull)processor
                            forName:(NSString *_Nonnull)name;

- (void)unregisterVideoFrameProcessorForName:(NSString *_Nonnull)name;

@end
