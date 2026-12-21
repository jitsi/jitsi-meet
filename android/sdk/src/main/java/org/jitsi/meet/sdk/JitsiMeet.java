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
package org.jitsi.meet.sdk;

import android.app.Activity;
import android.app.Application;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;

import com.facebook.react.ReactHost;
import com.oney.WebRTCModule.videoEffects.ProcessorProvider;
import com.oney.WebRTCModule.videoEffects.VideoFrameProcessorFactoryInterface;

import com.splashview.SplashView;
import org.jitsi.meet.sdk.log.JitsiMeetLogger;

public class JitsiMeet {

    /**
     * Default {@link JitsiMeetConferenceOptions} which will be used for all conferences. When
     * joining a conference these options will be merged with the ones passed to
     * {@link JitsiMeetView} join().
     */
    private static JitsiMeetConferenceOptions defaultConferenceOptions;

    public static JitsiMeetConferenceOptions getDefaultConferenceOptions() {
        return defaultConferenceOptions;
    }

    public static void setDefaultConferenceOptions(JitsiMeetConferenceOptions options) {
        if (options != null && options.getRoom() != null) {
            throw new RuntimeException("'room' must be null in the default conference options");
        }
        defaultConferenceOptions = options;
    }

    /**
     * Returns the current conference URL as a string.
     *
     * @return the current conference URL.
     */
    public static String getCurrentConference() {
        return OngoingConferenceTracker.getInstance().getCurrentConference();
    }

    /**
     * Helper to get the default conference options as a {@link Bundle}.
     *
     * @return a {@link Bundle} with the default conference options.
     */
    static Bundle getDefaultProps() {
        if (defaultConferenceOptions != null) {
            return defaultConferenceOptions.asProps();
        }

        return new Bundle();
    }

    /**
     * Used in development mode. It displays the React Native development menu.
     */
    public static void showDevOptions() {
        ReactHost reactHost = ReactHostHolder.getReactHost();

        if (reactHost != null && reactHost.getDevSupportManager() != null) {
            reactHost.getDevSupportManager().showDevOptionsDialog();
        }
    }

    /**
     * Starts the React Native runtime if it's not already running. Optional
     * warm-up after {@link #destroyReactNative()}; joining a conference also
     * restarts it on demand.
     *
     * @param context - Any {@link Context}; its application context is used.
     */
    public static void instantiateReactNative(Context context) {
        ReactHostHolder.initReactHost((Application) context.getApplicationContext());
    }

    /**
     * Destroys the React Native runtime, freeing its resources. Teardown is
     * asynchronous. Every {@link JitsiMeetView} must be disposed first; the
     * next {@link JitsiMeetView} join() re-creates the runtime.
     */
    public static void destroyReactNative() {
        ReactHostHolder.destroyReactHost();
    }

    public static boolean isCrashReportingDisabled(Context context) {
        SharedPreferences preferences = context.getSharedPreferences("jitsi-default-preferences", Context.MODE_PRIVATE);
        String value = preferences.getString("isCrashReportingDisabled", "");
        return Boolean.parseBoolean(value);
    }

    /**
     * Helper method to show the SplashScreen.
     *
     * @param activity - The activity on which to show the SplashScreen {@link Activity}.
     */
    public static void showSplashScreen(Activity activity) {
        try {
            SplashView.INSTANCE.showSplashView(activity);
        } catch (Exception e) {
            JitsiMeetLogger.e(e, "Failed to show splash screen");
        }
    }

    /**
     * Registers a video frame processor under a name. Set the {@code nativeVideoEffect} config to
     * that name (config override at join, or {@code BroadcastIntentHelper.buildOverwriteConfigIntent}
     * during the meeting) to apply it to the local front camera track; {@code virtualBackground.disabled}
     * turns it off. Set {@code nativeVideoEffect} to an empty string to stop the effect.
     *
     * Register before you join: the SDK looks up the name only when the track, the camera or the
     * effect changes, and react-native-webrtc reads the registry with no lock.
     *
     * {@code process()} must return a frame it owns ({@code retain()} the input to pass it through)
     * or {@code null} to send the original camera frame, which also drops the output of earlier
     * processors in a chain. {@code factory.build()} runs each time the effect is applied. Free each
     * processor's resources in {@code release()}: it runs once after the last {@code process()}, on the
     * capture thread, when the effect changes or the track is disposed. A shared processor gets
     * {@code release()} each time. {@code process()} can still run shortly after {@code CONFERENCE_TERMINATED}.
     */
    public static void registerVideoFrameProcessor(String name, VideoFrameProcessorFactoryInterface factory) {
        ProcessorProvider.addProcessor(name, factory);
    }

    public static void unregisterVideoFrameProcessor(String name) {
        try {
            ProcessorProvider.removeProcessor(name);
        } catch (RuntimeException e) {
            // ProcessorProvider throws for a name that is not registered.
            JitsiMeetLogger.w(e, "No video frame processor registered as " + name);
        }
    }
}
