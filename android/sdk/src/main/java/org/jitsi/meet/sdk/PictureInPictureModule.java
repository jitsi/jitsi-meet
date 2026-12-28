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

import android.annotation.TargetApi;
import android.app.Activity;
import android.app.ActivityManager;
import android.app.PendingIntent;
import android.app.PictureInPictureParams;
import android.app.RemoteAction;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.drawable.Icon;
import android.util.Rational;

import androidx.core.content.ContextCompat;
import androidx.localbroadcastmanager.content.LocalBroadcastManager;

import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.module.annotations.ReactModule;

import org.jitsi.meet.sdk.log.JitsiMeetLogger;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static android.content.Context.ACTIVITY_SERVICE;

@ReactModule(name = PictureInPictureModule.NAME)
class PictureInPictureModule extends ReactContextBaseJavaModule {

    public static final String NAME = "PictureInPicture";
    private static final String TAG = NAME;

    private static final String ACTION_TOGGLE_AUDIO = "org.jitsi.meet.PIP_TOGGLE_AUDIO";
    private static final String ACTION_HANG_UP = "org.jitsi.meet.PIP_HANG_UP";

    private static boolean isSupported;
    private boolean isEnabled;
    private boolean isAudioMuted;
    private boolean isInConference;

    private final BroadcastReceiver actionReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            JitsiMeetLogger.i(TAG + " Button tapped: " + intent.getAction());

            Intent action = ACTION_HANG_UP.equals(intent.getAction())
                ? BroadcastIntentHelper.buildHangUpIntent()
                : BroadcastIntentHelper.buildSetAudioMutedIntent(!isAudioMuted);

            LocalBroadcastManager.getInstance(context).sendBroadcast(action);
        }
    };

    private final BroadcastReceiver conferenceReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            BroadcastEvent.Type type = new BroadcastEvent(intent).getType();

            if (type == BroadcastEvent.Type.AUDIO_MUTED_CHANGED) {
                isAudioMuted = Boolean.parseBoolean(intent.getStringExtra("muted"));
            } else {
                isInConference = type == BroadcastEvent.Type.CONFERENCE_JOINED;

                String joinedMuted = intent.getStringExtra("isAudioMuted");

                if (isInConference && joinedMuted != null) {
                    isAudioMuted = Boolean.parseBoolean(joinedMuted);
                }
            }

            Activity activity = getCurrentActivity();

            if (activity != null && activity.isInPictureInPictureMode()) {
                activity.setPictureInPictureParams(buildParams());
            }
        }
    };

    public PictureInPictureModule(ReactApplicationContext reactContext) {
        super(reactContext);

        ActivityManager am = (ActivityManager) reactContext.getSystemService(ACTIVITY_SERVICE);

        // Android Go devices don't support PiP. There doesn't seem to be a better way to detect it than
        // to use ActivityManager.isLowRamDevice().
        // https://stackoverflow.com/questions/58340558/how-to-detect-android-go
        isSupported = !am.isLowRamDevice();

        IntentFilter actionFilter = new IntentFilter();
        actionFilter.addAction(ACTION_TOGGLE_AUDIO);
        actionFilter.addAction(ACTION_HANG_UP);
        ContextCompat.registerReceiver(reactContext, actionReceiver, actionFilter, ContextCompat.RECEIVER_NOT_EXPORTED);

        IntentFilter conferenceFilter = new IntentFilter();
        conferenceFilter.addAction(BroadcastEvent.Type.AUDIO_MUTED_CHANGED.getAction());
        conferenceFilter.addAction(BroadcastEvent.Type.CONFERENCE_JOINED.getAction());
        conferenceFilter.addAction(BroadcastEvent.Type.CONFERENCE_TERMINATED.getAction());
        LocalBroadcastManager.getInstance(reactContext).registerReceiver(conferenceReceiver, conferenceFilter);
    }

    @Override
    public void invalidate() {
        ReactApplicationContext context = getReactApplicationContext();

        context.unregisterReceiver(actionReceiver);
        LocalBroadcastManager.getInstance(context).unregisterReceiver(conferenceReceiver);

        super.invalidate();
    }

    private PictureInPictureParams buildParams() {
        Context context = getReactApplicationContext();
        List<RemoteAction> actions = new ArrayList<>();

        if (isInConference) {
            actions.add(buildAction(
                context,
                ACTION_TOGGLE_AUDIO,
                isAudioMuted ? R.drawable.ic_pip_mic_off : R.drawable.ic_pip_mic,
                isAudioMuted ? R.string.ongoing_notification_action_unmute : R.string.ongoing_notification_action_mute));
            actions.add(buildAction(
                context, ACTION_HANG_UP, R.drawable.ic_pip_hang_up, R.string.ongoing_notification_action_hang_up));
        }

        return new PictureInPictureParams.Builder()
            .setAspectRatio(new Rational(1, 1))
            .setActions(actions)
            .build();
    }

    private static RemoteAction buildAction(Context context, String action, int iconId, int titleId) {
        Intent intent = new Intent(action).setPackage(context.getPackageName());
        PendingIntent pendingIntent
            = PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_IMMUTABLE);
        String title = context.getString(titleId);

        return new RemoteAction(Icon.createWithResource(context, iconId), title, title, pendingIntent);
    }

    /**
     * Gets a {@code Map} of constants this module exports to JS. Supports JSON
     * types.
     *
     * @return a {@link Map} of constants this module exports to JS
     */
    @Override
    public Map<String, Object> getConstants() {
        Map<String, Object> constants = new HashMap<>();
        constants.put("SUPPORTED", isSupported);
        return constants;
    }

    /**
     * Enters Picture-in-Picture (mode) for the current {@link Activity}.
     * Supported on Android API >= 26 (Oreo) only.
     *
     * @throws IllegalStateException if {@link #isPictureInPictureSupported()}
     * returns {@code false} or if {@link #getCurrentActivity()} returns
     * {@code null}.
     * @throws RuntimeException if
     * {@link Activity#enterPictureInPictureMode(PictureInPictureParams)} fails.
     * That method can also throw a {@link RuntimeException} in various cases,
     * including when the activity is not visible (paused or stopped), if the
     * screen is locked or if the user has an activity pinned.
     */
    public void enterPictureInPicture() {
        if (!isEnabled) {
            return;
        }

        if (!isSupported) {
            throw new IllegalStateException("Picture-in-Picture not supported");
        }

        Activity currentActivity = getCurrentActivity();

        if (currentActivity == null) {
            throw new IllegalStateException("No current Activity!");
        }

        JitsiMeetLogger.i(TAG + " Entering Picture-in-Picture");

        // https://developer.android.com/reference/android/app/Activity.html#enterPictureInPictureMode(android.app.PictureInPictureParams)
        //
        // The system may disallow entering picture-in-picture in various cases,
        // including when the activity is not visible, if the screen is locked
        // or if the user has an activity pinned.
        if (!currentActivity.enterPictureInPictureMode(buildParams())) {
            throw new RuntimeException("Failed to enter Picture-in-Picture");
        }
    }

    /**
     * Enters Picture-in-Picture (mode) for the current {@link Activity}.
     * Supported on Android API >= 26 (Oreo) only.
     *
     * @param promise a {@code Promise} which will resolve with a {@code null}
     * value upon success, and an {@link Exception} otherwise.
     */
    @ReactMethod
    public void enterPictureInPicture(Promise promise) {
        try {
            enterPictureInPicture();
            promise.resolve(null);
        } catch (RuntimeException re) {
            promise.reject(re);
        }
    }

    @ReactMethod
    public void setPictureInPictureEnabled(Boolean enabled) {
        this.isEnabled = enabled;
    }

    public boolean isPictureInPictureSupported() {
        return isSupported;
    }

    @Override
    public String getName() {
        return NAME;
    }
}
