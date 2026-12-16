// Copyright (c) 2011 The KitDB Authors. All rights reserved.
// Use of this source code is governed by a BSD-style license that can be
// found in the LICENSE file. See the AUTHORS file for names of contributors.

#include "kitdb/c.h"

#include <string.h>

#include <cstdint>
#include <cstdlib>

#include "kitdb/cache.h"
#include "kitdb/comparator.h"
#include "kitdb/db.h"
#include "kitdb/env.h"
#include "kitdb/filter_policy.h"
#include "kitdb/iterator.h"
#include "kitdb/options.h"
#include "kitdb/status.h"
#include "kitdb/write_batch.h"

using kitdb::Cache;
using kitdb::Comparator;
using kitdb::CompressionType;
using kitdb::DB;
using kitdb::Env;
using kitdb::FileLock;
using kitdb::FilterPolicy;
using kitdb::Iterator;
using kitdb::kMajorVersion;
using kitdb::kMinorVersion;
using kitdb::Logger;
using kitdb::NewBloomFilterPolicy;
using kitdb::NewLRUCache;
using kitdb::Options;
using kitdb::RandomAccessFile;
using kitdb::Range;
using kitdb::ReadOptions;
using kitdb::SequentialFile;
using kitdb::Slice;
using kitdb::Snapshot;
using kitdb::Status;
using kitdb::WritableFile;
using kitdb::WriteBatch;
using kitdb::WriteOptions;

extern "C" {

struct kitdb_t {
  DB* rep;
};
struct kitdb_iterator_t {
  Iterator* rep;
};
struct kitdb_writebatch_t {
  WriteBatch rep;
};
struct kitdb_snapshot_t {
  const Snapshot* rep;
};
struct kitdb_readoptions_t {
  ReadOptions rep;
};
struct kitdb_writeoptions_t {
  WriteOptions rep;
};
struct kitdb_options_t {
  Options rep;
};
struct kitdb_cache_t {
  Cache* rep;
};
struct kitdb_seqfile_t {
  SequentialFile* rep;
};
struct kitdb_randomfile_t {
  RandomAccessFile* rep;
};
struct kitdb_writablefile_t {
  WritableFile* rep;
};
struct kitdb_logger_t {
  Logger* rep;
};
struct kitdb_filelock_t {
  FileLock* rep;
};

struct kitdb_comparator_t : public Comparator {
  ~kitdb_comparator_t() override { (*destructor_)(state_); }

  int Compare(const Slice& a, const Slice& b) const override {
    return (*compare_)(state_, a.data(), a.size(), b.data(), b.size());
  }

  const char* Name() const override { return (*name_)(state_); }

  // No-ops since the C binding does not support key shortening methods.
  void FindShortestSeparator(std::string*, const Slice&) const override {}
  void FindShortSuccessor(std::string* key) const override {}

  void* state_;
  void (*destructor_)(void*);
  int (*compare_)(void*, const char* a, size_t alen, const char* b,
                  size_t blen);
  const char* (*name_)(void*);
};

struct kitdb_filterpolicy_t : public FilterPolicy {
  ~kitdb_filterpolicy_t() override { (*destructor_)(state_); }

  const char* Name() const override { return (*name_)(state_); }

  void CreateFilter(const Slice* keys, int n, std::string* dst) const override {
    std::vector<const char*> key_pointers(n);
    std::vector<size_t> key_sizes(n);
    for (int i = 0; i < n; i++) {
      key_pointers[i] = keys[i].data();
      key_sizes[i] = keys[i].size();
    }
    size_t len;
    char* filter = (*create_)(state_, &key_pointers[0], &key_sizes[0], n, &len);
    dst->append(filter, len);
    std::free(filter);
  }

  bool KeyMayMatch(const Slice& key, const Slice& filter) const override {
    return (*key_match_)(state_, key.data(), key.size(), filter.data(),
                         filter.size());
  }

  void* state_;
  void (*destructor_)(void*);
  const char* (*name_)(void*);
  char* (*create_)(void*, const char* const* key_array,
                   const size_t* key_length_array, int num_keys,
                   size_t* filter_length);
  uint8_t (*key_match_)(void*, const char* key, size_t length,
                        const char* filter, size_t filter_length);
};

struct kitdb_env_t {
  Env* rep;
  bool is_default;
};

static bool SaveError(char** errptr, const Status& s) {
  assert(errptr != nullptr);
  if (s.ok()) {
    return false;
  } else if (*errptr == nullptr) {
    *errptr = strdup(s.ToString().c_str());
  } else {
    // TODO(sanjay): Merge with existing error?
    std::free(*errptr);
    *errptr = strdup(s.ToString().c_str());
  }
  return true;
}

static char* CopyString(const std::string& str) {
  char* result =
      reinterpret_cast<char*>(std::malloc(sizeof(char) * str.size()));
  std::memcpy(result, str.data(), sizeof(char) * str.size());
  return result;
}

kitdb_t* kitdb_open(const kitdb_options_t* options, const char* name,
                        char** errptr) {
  DB* db;
  if (SaveError(errptr, DB::Open(options->rep, std::string(name), &db))) {
    return nullptr;
  }
  kitdb_t* result = new kitdb_t;
  result->rep = db;
  return result;
}

void kitdb_close(kitdb_t* db) {
  delete db->rep;
  delete db;
}

void kitdb_put(kitdb_t* db, const kitdb_writeoptions_t* options,
                 const char* key, size_t keylen, const char* val, size_t vallen,
                 char** errptr) {
  SaveError(errptr,
            db->rep->Put(options->rep, Slice(key, keylen), Slice(val, vallen)));
}

void kitdb_delete(kitdb_t* db, const kitdb_writeoptions_t* options,
                    const char* key, size_t keylen, char** errptr) {
  SaveError(errptr, db->rep->Delete(options->rep, Slice(key, keylen)));
}

void kitdb_write(kitdb_t* db, const kitdb_writeoptions_t* options,
                   kitdb_writebatch_t* batch, char** errptr) {
  SaveError(errptr, db->rep->Write(options->rep, &batch->rep));
}

char* kitdb_get(kitdb_t* db, const kitdb_readoptions_t* options,
                  const char* key, size_t keylen, size_t* vallen,
                  char** errptr) {
  char* result = nullptr;
  std::string tmp;
  Status s = db->rep->Get(options->rep, Slice(key, keylen), &tmp);
  if (s.ok()) {
    *vallen = tmp.size();
    result = CopyString(tmp);
  } else {
    *vallen = 0;
    if (!s.IsNotFound()) {
      SaveError(errptr, s);
    }
  }
  return result;
}

kitdb_iterator_t* kitdb_create_iterator(
    kitdb_t* db, const kitdb_readoptions_t* options) {
  kitdb_iterator_t* result = new kitdb_iterator_t;
  result->rep = db->rep->NewIterator(options->rep);
  return result;
}

const kitdb_snapshot_t* kitdb_create_snapshot(kitdb_t* db) {
  kitdb_snapshot_t* result = new kitdb_snapshot_t;
  result->rep = db->rep->GetSnapshot();
  return result;
}

void kitdb_release_snapshot(kitdb_t* db,
                              const kitdb_snapshot_t* snapshot) {
  db->rep->ReleaseSnapshot(snapshot->rep);
  delete snapshot;
}

char* kitdb_property_value(kitdb_t* db, const char* propname) {
  std::string tmp;
  if (db->rep->GetProperty(Slice(propname), &tmp)) {
    // We use strdup() since we expect human readable output.
    return strdup(tmp.c_str());
  } else {
    return nullptr;
  }
}

void kitdb_approximate_sizes(kitdb_t* db, int num_ranges,
                               const char* const* range_start_key,
                               const size_t* range_start_key_len,
                               const char* const* range_limit_key,
                               const size_t* range_limit_key_len,
                               uint64_t* sizes) {
  Range* ranges = new Range[num_ranges];
  for (int i = 0; i < num_ranges; i++) {
    ranges[i].start = Slice(range_start_key[i], range_start_key_len[i]);
    ranges[i].limit = Slice(range_limit_key[i], range_limit_key_len[i]);
  }
  db->rep->GetApproximateSizes(ranges, num_ranges, sizes);
  delete[] ranges;
}

void kitdb_compact_range(kitdb_t* db, const char* start_key,
                           size_t start_key_len, const char* limit_key,
                           size_t limit_key_len) {
  Slice a, b;
  db->rep->CompactRange(
      // Pass null Slice if corresponding "const char*" is null
      (start_key ? (a = Slice(start_key, start_key_len), &a) : nullptr),
      (limit_key ? (b = Slice(limit_key, limit_key_len), &b) : nullptr));
}

void kitdb_destroy_db(const kitdb_options_t* options, const char* name,
                        char** errptr) {
  SaveError(errptr, DestroyDB(name, options->rep));
}

void kitdb_repair_db(const kitdb_options_t* options, const char* name,
                       char** errptr) {
  SaveError(errptr, RepairDB(name, options->rep));
}

void kitdb_iter_destroy(kitdb_iterator_t* iter) {
  delete iter->rep;
  delete iter;
}

uint8_t kitdb_iter_valid(const kitdb_iterator_t* iter) {
  return iter->rep->Valid();
}

void kitdb_iter_seek_to_first(kitdb_iterator_t* iter) {
  iter->rep->SeekToFirst();
}

void kitdb_iter_seek_to_last(kitdb_iterator_t* iter) {
  iter->rep->SeekToLast();
}

void kitdb_iter_seek(kitdb_iterator_t* iter, const char* k, size_t klen) {
  iter->rep->Seek(Slice(k, klen));
}

void kitdb_iter_next(kitdb_iterator_t* iter) { iter->rep->Next(); }

void kitdb_iter_prev(kitdb_iterator_t* iter) { iter->rep->Prev(); }

const char* kitdb_iter_key(const kitdb_iterator_t* iter, size_t* klen) {
  Slice s = iter->rep->key();
  *klen = s.size();
  return s.data();
}

const char* kitdb_iter_value(const kitdb_iterator_t* iter, size_t* vlen) {
  Slice s = iter->rep->value();
  *vlen = s.size();
  return s.data();
}

void kitdb_iter_get_error(const kitdb_iterator_t* iter, char** errptr) {
  SaveError(errptr, iter->rep->status());
}

kitdb_writebatch_t* kitdb_writebatch_create() {
  return new kitdb_writebatch_t;
}

void kitdb_writebatch_destroy(kitdb_writebatch_t* b) { delete b; }

void kitdb_writebatch_clear(kitdb_writebatch_t* b) { b->rep.Clear(); }

void kitdb_writebatch_put(kitdb_writebatch_t* b, const char* key,
                            size_t klen, const char* val, size_t vlen) {
  b->rep.Put(Slice(key, klen), Slice(val, vlen));
}

void kitdb_writebatch_delete(kitdb_writebatch_t* b, const char* key,
                               size_t klen) {
  b->rep.Delete(Slice(key, klen));
}

void kitdb_writebatch_iterate(const kitdb_writebatch_t* b, void* state,
                                void (*put)(void*, const char* k, size_t klen,
                                            const char* v, size_t vlen),
                                void (*deleted)(void*, const char* k,
                                                size_t klen)) {
  class H : public WriteBatch::Handler {
   public:
    void* state_;
    void (*put_)(void*, const char* k, size_t klen, const char* v, size_t vlen);
    void (*deleted_)(void*, const char* k, size_t klen);
    void Put(const Slice& key, const Slice& value) override {
      (*put_)(state_, key.data(), key.size(), value.data(), value.size());
    }
    void Delete(const Slice& key) override {
      (*deleted_)(state_, key.data(), key.size());
    }
  };
  H handler;
  handler.state_ = state;
  handler.put_ = put;
  handler.deleted_ = deleted;
  b->rep.Iterate(&handler);
}

void kitdb_writebatch_append(kitdb_writebatch_t* destination,
                               const kitdb_writebatch_t* source) {
  destination->rep.Append(source->rep);
}

kitdb_options_t* kitdb_options_create() { return new kitdb_options_t; }

void kitdb_options_destroy(kitdb_options_t* options) { delete options; }

void kitdb_options_set_comparator(kitdb_options_t* opt,
                                    kitdb_comparator_t* cmp) {
  opt->rep.comparator = cmp;
}

void kitdb_options_set_filter_policy(kitdb_options_t* opt,
                                       kitdb_filterpolicy_t* policy) {
  opt->rep.filter_policy = policy;
}

void kitdb_options_set_create_if_missing(kitdb_options_t* opt, uint8_t v) {
  opt->rep.create_if_missing = v;
}

void kitdb_options_set_error_if_exists(kitdb_options_t* opt, uint8_t v) {
  opt->rep.error_if_exists = v;
}

void kitdb_options_set_paranoid_checks(kitdb_options_t* opt, uint8_t v) {
  opt->rep.paranoid_checks = v;
}

void kitdb_options_set_env(kitdb_options_t* opt, kitdb_env_t* env) {
  opt->rep.env = (env ? env->rep : nullptr);
}

void kitdb_options_set_info_log(kitdb_options_t* opt, kitdb_logger_t* l) {
  opt->rep.info_log = (l ? l->rep : nullptr);
}

void kitdb_options_set_write_buffer_size(kitdb_options_t* opt, size_t s) {
  opt->rep.write_buffer_size = s;
}

void kitdb_options_set_max_open_files(kitdb_options_t* opt, int n) {
  opt->rep.max_open_files = n;
}

void kitdb_options_set_cache(kitdb_options_t* opt, kitdb_cache_t* c) {
  opt->rep.block_cache = c->rep;
}

void kitdb_options_set_block_size(kitdb_options_t* opt, size_t s) {
  opt->rep.block_size = s;
}

void kitdb_options_set_block_restart_interval(kitdb_options_t* opt, int n) {
  opt->rep.block_restart_interval = n;
}

void kitdb_options_set_max_file_size(kitdb_options_t* opt, size_t s) {
  opt->rep.max_file_size = s;
}

void kitdb_options_set_compression(kitdb_options_t* opt, int t) {
  opt->rep.compression = static_cast<CompressionType>(t);
}

kitdb_comparator_t* kitdb_comparator_create(
    void* state, void (*destructor)(void*),
    int (*compare)(void*, const char* a, size_t alen, const char* b,
                   size_t blen),
    const char* (*name)(void*)) {
  kitdb_comparator_t* result = new kitdb_comparator_t;
  result->state_ = state;
  result->destructor_ = destructor;
  result->compare_ = compare;
  result->name_ = name;
  return result;
}

void kitdb_comparator_destroy(kitdb_comparator_t* cmp) { delete cmp; }

kitdb_filterpolicy_t* kitdb_filterpolicy_create(
    void* state, void (*destructor)(void*),
    char* (*create_filter)(void*, const char* const* key_array,
                           const size_t* key_length_array, int num_keys,
                           size_t* filter_length),
    uint8_t (*key_may_match)(void*, const char* key, size_t length,
                             const char* filter, size_t filter_length),
    const char* (*name)(void*)) {
  kitdb_filterpolicy_t* result = new kitdb_filterpolicy_t;
  result->state_ = state;
  result->destructor_ = destructor;
  result->create_ = create_filter;
  result->key_match_ = key_may_match;
  result->name_ = name;
  return result;
}

void kitdb_filterpolicy_destroy(kitdb_filterpolicy_t* filter) {
  delete filter;
}

kitdb_filterpolicy_t* kitdb_filterpolicy_create_bloom(int bits_per_key) {
  // Make a kitdb_filterpolicy_t, but override all of its methods so
  // they delegate to a NewBloomFilterPolicy() instead of user
  // supplied C functions.
  struct Wrapper : public kitdb_filterpolicy_t {
    static void DoNothing(void*) {}

    ~Wrapper() { delete rep_; }
    const char* Name() const { return rep_->Name(); }
    void CreateFilter(const Slice* keys, int n, std::string* dst) const {
      return rep_->CreateFilter(keys, n, dst);
    }
    bool KeyMayMatch(const Slice& key, const Slice& filter) const {
      return rep_->KeyMayMatch(key, filter);
    }

    const FilterPolicy* rep_;
  };
  Wrapper* wrapper = new Wrapper;
  wrapper->rep_ = NewBloomFilterPolicy(bits_per_key);
  wrapper->state_ = nullptr;
  wrapper->destructor_ = &Wrapper::DoNothing;
  return wrapper;
}

kitdb_readoptions_t* kitdb_readoptions_create() {
  return new kitdb_readoptions_t;
}

void kitdb_readoptions_destroy(kitdb_readoptions_t* opt) { delete opt; }

void kitdb_readoptions_set_verify_checksums(kitdb_readoptions_t* opt,
                                              uint8_t v) {
  opt->rep.verify_checksums = v;
}

void kitdb_readoptions_set_fill_cache(kitdb_readoptions_t* opt, uint8_t v) {
  opt->rep.fill_cache = v;
}

void kitdb_readoptions_set_snapshot(kitdb_readoptions_t* opt,
                                      const kitdb_snapshot_t* snap) {
  opt->rep.snapshot = (snap ? snap->rep : nullptr);
}

kitdb_writeoptions_t* kitdb_writeoptions_create() {
  return new kitdb_writeoptions_t;
}

void kitdb_writeoptions_destroy(kitdb_writeoptions_t* opt) { delete opt; }

void kitdb_writeoptions_set_sync(kitdb_writeoptions_t* opt, uint8_t v) {
  opt->rep.sync = v;
}

kitdb_cache_t* kitdb_cache_create_lru(size_t capacity) {
  kitdb_cache_t* c = new kitdb_cache_t;
  c->rep = NewLRUCache(capacity);
  return c;
}

void kitdb_cache_destroy(kitdb_cache_t* cache) {
  delete cache->rep;
  delete cache;
}

kitdb_env_t* kitdb_create_default_env() {
  kitdb_env_t* result = new kitdb_env_t;
  result->rep = Env::Default();
  result->is_default = true;
  return result;
}

void kitdb_env_destroy(kitdb_env_t* env) {
  if (!env->is_default) delete env->rep;
  delete env;
}

char* kitdb_env_get_test_directory(kitdb_env_t* env) {
  std::string result;
  if (!env->rep->GetTestDirectory(&result).ok()) {
    return nullptr;
  }

  char* buffer = static_cast<char*>(std::malloc(result.size() + 1));
  std::memcpy(buffer, result.data(), result.size());
  buffer[result.size()] = '\0';
  return buffer;
}

void kitdb_free(void* ptr) { std::free(ptr); }

int kitdb_major_version() { return kMajorVersion; }

int kitdb_minor_version() { return kMinorVersion; }

}  // end extern "C"
