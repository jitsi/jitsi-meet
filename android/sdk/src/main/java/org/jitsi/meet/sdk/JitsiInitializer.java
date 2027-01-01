/*
 * Copyright @ 2021-present 8x8, Inc.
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

import android.app.Application;
import android.content.Context;
import android.util.Log;

import androidx.annotation.NonNull;
import androidx.startup.Initializer;

import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint;
import com.facebook.react.soloader.OpenSourceMergedSoMapping;
import com.facebook.soloader.SoLoader;

import org.conscrypt.Conscrypt;
import org.wonday.orientation.OrientationActivityLifecycle;

import java.io.IOException;
import java.security.Provider;
import java.security.Security;
import java.util.Collections;
import java.util.List;

public class JitsiInitializer implements Initializer<Boolean> {

    private static final String TAG = JitsiInitializer.class.getCanonicalName();

    private static final String CONSCRYPT_PROVIDER_NAME = "JitsiConscrypt";

    @NonNull
    @Override
    public Boolean create(@NonNull Context context) {
        Log.d(this.getClass().getCanonicalName(), "create");

        installBundledConscrypt();

        try {
            SoLoader.init(context, OpenSourceMergedSoMapping.INSTANCE);
        } catch (IOException e) {
            throw new RuntimeException(e);
        }

        // JNI shim that wires DefaultTurboModuleManagerDelegate::javaModuleProvider
        // to this SDK's TurboModules (see JitsiTurboModuleProvider.cpp). Must run
        // before RN starts.
        SoLoader.loadLibrary("jitsisdkmodules");

        DefaultNewArchitectureEntryPoint.load();

        JitsiMeetUncaughtExceptionHandler.register();

        ((Application) context).registerActivityLifecycleCallbacks(
            OrientationActivityLifecycle.getInstance());

        ReactHostHolder.initReactHost((Application) context);

        return true;
    }

    /**
     * Registers the Conscrypt (BoringSSL) library bundled with the APK as the
     * highest-priority JSSE provider, so that every TLS socket created in this process --
     * including the ones OkHttp creates for React Native networking and WebSockets -- comes
     * from the bundled BoringSSL build instead of the OS one. The bundled build offers the
     * hybrid post-quantum key exchange X25519MLKEM768 by default (Conscrypt 2.7.0+),
     * regardless of the device's Android version or Mainline Conscrypt update status.
     * <p>
     * Trust decisions are left to the platform's TrustManagerFactory, so the app's
     * network_security_config.xml (system/user trust anchors, cleartext rules) keeps working.
     */
    private static void installBundledConscrypt() {
        try {
            if (Security.getProvider(CONSCRYPT_PROVIDER_NAME) == null) {
                Provider provider
                    = Conscrypt.newProviderBuilder()
                        // The OS already registers a provider named "Conscrypt"; inserting
                        // another one with the same name would silently fail.
                        .setName(CONSCRYPT_PROVIDER_NAME)
                        // Don't hijack TrustManagerFactory: keep the platform's PKIX provider
                        // (and thus the network security config) in charge of trust anchors.
                        .provideTrustManager(false)
                        .build();
                int position = Security.insertProviderAt(provider, 1);
                Log.d(TAG,
                    "Bundled Conscrypt installed at provider position " + position
                        + ", version " + Conscrypt.version());
            }
        } catch (Throwable t) {
            // Fall back to the platform TLS stack if the bundled provider cannot be installed.
            Log.w(TAG, "Failed to install bundled Conscrypt provider", t);
        }
    }

    @NonNull
    @Override
    public List<Class<? extends Initializer<?>>> dependencies() {
        return Collections.emptyList();
    }
}
