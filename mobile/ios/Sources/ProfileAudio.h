#pragma once
#include <stdint.h>
#include <stddef.h>
// Returns a malloc-owned PCM WAV. Only used for short public osu! previews.
uint8_t *wave_preview(const uint8_t *bytes, size_t count, size_t *written);

#ifdef __OBJC__
#import "ConnectScript.h"
#import "WaveMeter.h"
#endif
