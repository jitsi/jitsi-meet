// Restores `DefaultTurboModuleManagerDelegate::javaModuleProvider` so SDK
// consumers don't need to ship libappmodules.so themselves. 
// 
// All modules go through this provider — there is no
// Native Module path anymore. 
// 
// Delegates to:
//   - SdkSpec_ModuleProvider (this SDK's own TurboModules)
//   - FBReactNativeSpec_ModuleProvider (RN core)
//   - autolinking_ModuleProvider (every autolinked RN lib, list emitted by
//     the RN gradle plugin into autolinking.cpp at build time)
//
// Also registers the Fabric component descriptors of every autolinked RN lib
// (autolinking_registerProviders, from the same generated file). Without them
// RN uses its generic fallback for those components, so layout done in C++,
// such as SafeAreaView's padding, is never applied.

#include <DefaultComponentsRegistry.h>
#include <DefaultTurboModuleManagerDelegate.h>
#include <FBReactNativeSpec.h>
#include <SdkSpec.h>
#include <autolinking.h>
#include <ReactCommon/JavaTurboModule.h>
#include <ReactCommon/TurboModule.h>
#include <fbjni/fbjni.h>
#include <react/renderer/componentregistry/ComponentDescriptorProviderRegistry.h>

namespace {

std::shared_ptr<facebook::react::TurboModule> jitsiJavaModuleProvider(
    const std::string& name,
    const facebook::react::JavaTurboModule::InitParams& params) {
  if (auto m = facebook::react::SdkSpec_ModuleProvider(name, params)) return m;
  if (auto m = facebook::react::FBReactNativeSpec_ModuleProvider(name, params)) return m;
  if (auto m = facebook::react::autolinking_ModuleProvider(name, params)) return m;
  return nullptr;
}

// Registers the Fabric component descriptors of every autolinked RN lib.
void jitsiRegisterComponents(
    std::shared_ptr<const facebook::react::ComponentDescriptorProviderRegistry> registry) {
  facebook::react::autolinking_registerProviders(registry);
}

}  // namespace

JNIEXPORT jint JNICALL JNI_OnLoad(JavaVM* vm, void* /*reserved*/) {
  return facebook::jni::initialize(vm, [] {
    facebook::react::DefaultTurboModuleManagerDelegate::javaModuleProvider =
        &jitsiJavaModuleProvider;
    facebook::react::DefaultComponentsRegistry::registerComponentDescriptorsFromEntryPoint =
        &jitsiRegisterComponents;
  });
}
