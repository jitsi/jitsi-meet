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

import com.facebook.react.common.build.ReactBuildConfig;
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint;
import com.facebook.react.soloader.OpenSourceMergedSoMapping;
import com.facebook.soloader.SoLoader;

import org.wonday.orientation.OrientationActivityLifecycle;

import java.io.IOException;
import java.util.Collections;
import java.util.List;

public class JitsiInitializer implements Initializer<Boolean> {

    private static native void registerComponents();

    @NonNull
    @Override
    public Boolean create(@NonNull Context context) {
        Log.d(this.getClass().getCanonicalName(), "create");

        try {
            SoLoader.init(context, OpenSourceMergedSoMapping.INSTANCE);
        } catch (IOException e) {
            throw new RuntimeException(e);
        }

        // JNI shim that wires DefaultTurboModuleManagerDelegate::javaModuleProvider
        // to this SDK's TurboModules (see JitsiTurboModuleProvider.cpp). Must run
        // before RN starts.
        SoLoader.loadLibrary("jitsisdkmodules");

        if (BuildConfig.DEBUG == ReactBuildConfig.DEBUG) {
            registerComponents();
        } else {
            Log.w(this.getClass().getCanonicalName(), "Fabric components not registered: SDK and React Native build modes differ");
        }

        DefaultNewArchitectureEntryPoint.load();

        JitsiMeetUncaughtExceptionHandler.register();

        ((Application) context).registerActivityLifecycleCallbacks(
            OrientationActivityLifecycle.getInstance());

        ReactHostHolder.initReactHost((Application) context);

        return true;
    }

    @NonNull
    @Override
    public List<Class<? extends Initializer<?>>> dependencies() {
        return Collections.emptyList();
    }
}
