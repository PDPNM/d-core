plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val doomUrl: String = (project.findProperty("DOOM_APP_URL") as String?)
    ?.takeIf { it.startsWith("http") }
    ?: "https://doom-core.vercel.app"

android {
    namespace = "com.doom.apex"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.doom.apex"
        minSdk = 26
        targetSdk = 35
        versionCode = 2
        versionName = "7.0.0"
        buildConfigField("String", "DOOM_URL", "\"$doomUrl\"")
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        release {
            isMinifyEnabled = false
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
