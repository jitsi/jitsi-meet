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

import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;

import java.util.HashSet;
import java.util.Set;

import org.jitsi.meet.sdk.log.JitsiMeetLogger;


/**
 * {@link AudioModeModule.AudioDeviceHandlerInterface} module implementing device handling for
 * all post-M Android versions. This handler can be used on any Android versions >= M, but by
 * default it's only used on versions < O, since versions >= O use ConnectionService, but it
 * can be disabled.
 */
class AudioDeviceHandlerGeneric implements
        AudioModeModule.AudioDeviceHandlerInterface,
        AudioManager.OnAudioFocusChangeListener {

    private final static String TAG = AudioDeviceHandlerGeneric.class.getSimpleName();

    /**
     * Reference to the main {@code AudioModeModule}.
     */
    private AudioModeModule module;

    /**
     * Constant defining a Hearing Aid. Only available on API level >= 28.
     * The value of: AudioDeviceInfo.TYPE_HEARING_AID
     */
    private static final int TYPE_HEARING_AID = 23;

    /**
     * Constant defining a USB headset. Only available on API level >= 26.
     * The value of: AudioDeviceInfo.TYPE_USB_HEADSET
     */
    private static final int TYPE_USB_HEADSET = 22;

    /**
     * Constant defining a Bluetooth LE Audio headset. Only available on API level >= 31.
     * The value of: AudioDeviceInfo.TYPE_BLE_HEADSET
     */
    private static final int TYPE_BLE_HEADSET = 26;

    /**
     * Indicator that we have lost audio focus.
     */
    private boolean audioFocusLost = false;

    /**
     * Last audio mode we requested; used to detect the system resetting it mid-call.
     */
    private int lastRequestedMode = AudioModeModule.DEFAULT;

    /**
     * Re-asserts the audio mode when the system resets it mid-call (API >= 31).
     */
    private AudioManager.OnModeChangedListener modeChangedListener;

    /**
     * Whether we asked the system to route communication audio to a Bluetooth LE Audio headset.
     * Such a headset has no SCO link: it is selected with
     * {@link AudioManager#setCommunicationDevice(AudioDeviceInfo)} (API >= 31) and stays selected
     * until that request is cleared. Only accessed from {@link #requestBleHeadset()} and
     * {@link #releaseBleHeadset()}, which are synchronized because {@link #stop()} can run outside
     * the audio thread.
     */
    private boolean bleHeadsetRequested = false;

    /**
     * {@link AudioManager} instance used to interact with the Android audio
     * subsystem.
     */
    private AudioManager audioManager;

    /**
     * {@link Runnable} for running audio device detection in the audio thread.
     * This is only used on Android >= M.
     */
    private final Runnable onAudioDeviceChangeRunner = new Runnable() {
        @Override
        public void run() {
            Set<String> devices = new HashSet<>();
            AudioDeviceInfo[] deviceInfos = audioManager.getDevices(AudioManager.GET_DEVICES_ALL);

            for (AudioDeviceInfo info: deviceInfos) {
                switch (info.getType()) {
                    case AudioDeviceInfo.TYPE_BLUETOOTH_SCO:
                        devices.add(AudioModeModule.DEVICE_BLUETOOTH);
                        break;
                    case TYPE_BLE_HEADSET:
                        // Only the output can be selected as the communication device; the
                        // input of the same headset is added and removed separately.
                        if (info.isSink()) {
                            devices.add(AudioModeModule.DEVICE_BLUETOOTH);
                        }
                        break;
                    case AudioDeviceInfo.TYPE_BUILTIN_EARPIECE:
                        devices.add(AudioModeModule.DEVICE_EARPIECE);
                        break;
                    case AudioDeviceInfo.TYPE_BUILTIN_SPEAKER:
                    case AudioDeviceInfo.TYPE_HDMI:
                        devices.add(AudioModeModule.DEVICE_SPEAKER);
                        break;
                    case AudioDeviceInfo.TYPE_WIRED_HEADPHONES:
                    case AudioDeviceInfo.TYPE_WIRED_HEADSET:
                    case TYPE_HEARING_AID:
                    case TYPE_USB_HEADSET:
                        devices.add(AudioModeModule.DEVICE_HEADPHONES);
                        break;
                }
            }

            module.replaceDevices(devices);

            JitsiMeetLogger.i(TAG + " Available audio devices: " + devices.toString());

            module.updateAudioRoute();
        }
    };

    private final android.media.AudioDeviceCallback audioDeviceCallback =
        new android.media.AudioDeviceCallback() {
            @Override
            public void onAudioDevicesAdded(
                AudioDeviceInfo[] addedDevices) {
                JitsiMeetLogger.d(TAG + " Audio devices added");
                onAudioDeviceChange();
            }

            @Override
            public void onAudioDevicesRemoved(
                AudioDeviceInfo[] removedDevices) {
                JitsiMeetLogger.d(TAG + " Audio devices removed");
                onAudioDeviceChange();
            }
        };

    public AudioDeviceHandlerGeneric(AudioManager audioManager) {
        this.audioManager = audioManager;
    }

    /**
     * Helper method to trigger an audio route update when devices change. It
     * makes sure the operation is performed on the audio thread.
     */
    private void onAudioDeviceChange() {
        module.runInAudioThread(onAudioDeviceChangeRunner);
    }

    /**
     * {@link AudioManager.OnAudioFocusChangeListener} interface method. Called
     * when the audio focus of the system is updated.
     *
     * @param focusChange - The type of focus change.
     */
    @Override
    public void onAudioFocusChange(final int focusChange) {
        module.runInAudioThread(new Runnable() {
            @Override
            public void run() {
                switch (focusChange) {
                    case AudioManager.AUDIOFOCUS_GAIN: {
                        JitsiMeetLogger.d(TAG + " Audio focus gained");
                        // Some other application potentially stole our audio focus
                        // temporarily. Restore our mode.
                        if (audioFocusLost) {
                            module.resetAudioRoute();
                        }
                        audioFocusLost = false;
                        break;
                    }
                    case AudioManager.AUDIOFOCUS_LOSS:
                    case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT:
                    case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK: {
                        JitsiMeetLogger.d(TAG + " Audio focus lost");
                        audioFocusLost = true;
                        break;
                    }
                }
            }
        });
    }

    /**
     * Helper method to set the output route to a Bluetooth device.
     *
     * @param enabled true if Bluetooth should use used, false otherwise.
     */
    private void setBluetoothAudioRoute(boolean enabled) {
        if (enabled) {
            if (requestBleHeadset()) {
                return;
            }
            audioManager.startBluetoothSco();
            audioManager.setBluetoothScoOn(true);
        } else {
            audioManager.setBluetoothScoOn(false);
            audioManager.stopBluetoothSco();
        }
    }

    /**
     * Routes communication audio to the connected Bluetooth LE Audio headset, if there is one.
     *
     * @return true if an LE Audio headset was selected, false if the SCO path should be used.
     */
    private synchronized boolean requestBleHeadset() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            return false;
        }

        for (AudioDeviceInfo info: audioManager.getAvailableCommunicationDevices()) {
            if (info.getType() == TYPE_BLE_HEADSET) {
                if (audioManager.setCommunicationDevice(info)) {
                    bleHeadsetRequested = true;
                    JitsiMeetLogger.i(TAG + " LE Audio headset selected");

                    return true;
                }

                JitsiMeetLogger.w(TAG + " LE Audio headset could not be selected");
            }
        }

        JitsiMeetLogger.i(TAG + " No LE Audio headset available, using SCO");

        return false;
    }

    /**
     * Gives up the LE Audio headset selected by {@link #requestBleHeadset()}. The system keeps one
     * communication device request per application, shared with the host application, so the
     * request is cleared only while an LE Audio headset is still the communication device: a
     * device selected by the host afterwards is left alone.
     *
     * The system reports the communication device of the application that owns the audio mode, so
     * this has to run while the mode is still ours.
     */
    private synchronized void releaseBleHeadset() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || !bleHeadsetRequested) {
            return;
        }

        bleHeadsetRequested = false;

        AudioDeviceInfo current = audioManager.getCommunicationDevice();

        if (current != null && current.getType() == TYPE_BLE_HEADSET) {
            audioManager.clearCommunicationDevice();
        }
    }

    @Override
    public void start(AudioModeModule audioModeModule) {
        JitsiMeetLogger.i("Using " + TAG + " as the audio device handler");

        module = audioModeModule;

        // Setup runtime device change detection.
        audioManager.registerAudioDeviceCallback(audioDeviceCallback, null);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            modeChangedListener = newMode -> {
                if (lastRequestedMode != AudioModeModule.DEFAULT
                        && newMode != AudioManager.MODE_IN_COMMUNICATION) {
                    JitsiMeetLogger.w(TAG + " Re-asserting audio mode after mid-call reset");
                    module.resetAudioRoute();
                }
            };
            audioManager.addOnModeChangedListener(module::runInAudioThread, modeChangedListener);
        }

        // Do an initial detection.
        onAudioDeviceChange();
    }

    @Override
    public void stop() {
        audioManager.unregisterAudioDeviceCallback(audioDeviceCallback);

        if (modeChangedListener != null) {
            audioManager.removeOnModeChangedListener(modeChangedListener);
            modeChangedListener = null;
        }

        // The next handler would not know about the request and could not clear it.
        releaseBleHeadset();
    }

    @Override
    public void setAudioRoute(String device) {
        boolean bluetooth = device.equals(AudioModeModule.DEVICE_BLUETOOTH);

        // Before the speaker is turned on: on API >= 31 the speaker is a communication device
        // request too, and clearing afterwards would cancel it.
        if (!bluetooth) {
            releaseBleHeadset();
        }

        // Turn speaker on / off
        audioManager.setSpeakerphoneOn(device.equals(AudioModeModule.DEVICE_SPEAKER));

        // Turn bluetooth on / off
        setBluetoothAudioRoute(bluetooth);
    }

    @Override
    public boolean setMode(int mode) {
        lastRequestedMode = mode;

        if (mode == AudioModeModule.DEFAULT) {
            audioFocusLost = false;
            // Before the mode is given up, see releaseBleHeadset().
            releaseBleHeadset();
            audioManager.setMode(AudioManager.MODE_NORMAL);
            audioManager.abandonAudioFocus(this);
            audioManager.setSpeakerphoneOn(false);
            setBluetoothAudioRoute(false);

            return true;
        }

        audioManager.setMode(AudioManager.MODE_IN_COMMUNICATION);
        audioManager.setMicrophoneMute(false);

        int gotFocus = audioManager.requestAudioFocus(new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(
                new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build()
            )
            .setAcceptsDelayedFocusGain(true)
            .setOnAudioFocusChangeListener(this)
            .build()
        );

        if (gotFocus == AudioManager.AUDIOFOCUS_REQUEST_FAILED) {
            JitsiMeetLogger.w(TAG + " Audio focus request failed");
            return false;
        }

        return true;
    }
}
