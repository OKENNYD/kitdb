// Copyright (c) 2011 The KitDB Authors. All rights reserved.
// Use of this source code is governed by a BSD-style license that can be
// found in the LICENSE file. See the AUTHORS file for names of contributors.

#include "kitdb/options.h"

#include "kitdb/comparator.h"
#include "kitdb/env.h"

namespace kitdb {

Options::Options() : comparator(BytewiseComparator()), env(Env::Default()) {}

}  // namespace kitdb
