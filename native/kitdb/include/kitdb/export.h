// Copyright (c) 2017 The KitDB Authors. All rights reserved.
// Use of this source code is governed by a BSD-style license that can be
// found in the LICENSE file. See the AUTHORS file for names of contributors.

#ifndef STORAGE_KITDB_INCLUDE_EXPORT_H_
#define STORAGE_KITDB_INCLUDE_EXPORT_H_

#if !defined(KITDB_EXPORT)

#if defined(KITDB_SHARED_LIBRARY)
#if defined(_WIN32)

#if defined(KITDB_COMPILE_LIBRARY)
#define KITDB_EXPORT __declspec(dllexport)
#else
#define KITDB_EXPORT __declspec(dllimport)
#endif  // defined(KITDB_COMPILE_LIBRARY)

#else  // defined(_WIN32)
#if defined(KITDB_COMPILE_LIBRARY)
#define KITDB_EXPORT __attribute__((visibility("default")))
#else
#define KITDB_EXPORT
#endif
#endif  // defined(_WIN32)

#else  // defined(KITDB_SHARED_LIBRARY)
#define KITDB_EXPORT
#endif

#endif  // !defined(KITDB_EXPORT)

#endif  // STORAGE_KITDB_INCLUDE_EXPORT_H_
