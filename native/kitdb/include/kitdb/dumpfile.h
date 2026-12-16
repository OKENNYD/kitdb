// Copyright (c) 2014 The KitDB Authors. All rights reserved.
// Use of this source code is governed by a BSD-style license that can be
// found in the LICENSE file. See the AUTHORS file for names of contributors.

#ifndef STORAGE_KITDB_INCLUDE_DUMPFILE_H_
#define STORAGE_KITDB_INCLUDE_DUMPFILE_H_

#include <string>

#include "kitdb/env.h"
#include "kitdb/export.h"
#include "kitdb/status.h"

namespace kitdb {

// Dump the contents of the file named by fname in text format to
// *dst.  Makes a sequence of dst->Append() calls; each call is passed
// the newline-terminated text corresponding to a single item found
// in the file.
//
// Returns a non-OK result if fname does not name a kitdb storage
// file, or if the file cannot be read.
KITDB_EXPORT Status DumpFile(Env* env, const std::string& fname,
                               WritableFile* dst);

}  // namespace kitdb

#endif  // STORAGE_KITDB_INCLUDE_DUMPFILE_H_
