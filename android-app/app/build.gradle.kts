plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val doomUrl: String = (project.findProperty("DOOM_APP_URL") as String?)
    ?.takeIf { it.startsWith("http") }
    ?: "https://doom-core.vercel.app"

// Set by the build workflow only when the owner's signing key is stored in GitHub secrets.
val keystorePath: String? = System.getenv("DOOM_KEYSTORE_FILE")

android {
    namespace = "com.doom.apex"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.doom.apex"
        minSdk = 26
        targetSdk = 35
        versionCode = 4
        versionName = "7.2.0"
        buildConfigField("String", "DOOM_URL", "\"$doomUrl\"")
    }

    buildFeatures {
        buildConfig = true
    }

    signingConfigs {
        if (keystorePath != null) {
            create("release") {
                storeFile = file(keystorePath)
                storePassword = System.getenv("DOOM_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("DOOM_KEY_ALIAS")
                keyPassword = System.getenv("DOOM_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.12.1")
}
