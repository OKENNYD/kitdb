// Copyright (c) 2011 The KitDB Authors. All rights reserved.
// Use of this source code is governed by a BSD-style license that can be
// found in the LICENSE file. See the AUTHORS file for names of contributors.

#ifndef STORAGE_KITDB_PORT_PORT_H_
#define STORAGE_KITDB_PORT_PORT_H_

#include <string.h>

// Include the appropriate platform specific file below.  If you are
// porting to a new platform, see "port_example.h" for documentation
// of what the new port_<platform>.h file must provide.
#if defined(KITDB_PLATFORM_POSIX) || defined(KITDB_PLATFORM_WINDOWS)
#include "port/port_stdcxx.h"
#elif defined(KITDB_PLATFORM_CHROMIUM)
#include "port/port_chromium.h"
#endif

#endif  // STORAGE_KITDB_PORT_PORT_H_
