/* Copyright (c) 2011 The KitDB Authors. All rights reserved.
   Use of this source code is governed by a BSD-style license that can be
   found in the LICENSE file. See the AUTHORS file for names of contributors. */

#include "kitdb/c.h"

#include <stddef.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

const char* phase = "";

static void StartPhase(const char* name) {
  fprintf(stderr, "=== Test %s\n", name);
  phase = name;
}

#define CheckNoError(err)                                               \
  if ((err) != NULL) {                                                  \
    fprintf(stderr, "%s:%d: %s: %s\n", __FILE__, __LINE__, phase, (err)); \
    abort();                                                            \
  }

#define CheckCondition(cond)                                            \
  if (!(cond)) {                                                        \
    fprintf(stderr, "%s:%d: %s: %s\n", __FILE__, __LINE__, phase, #cond); \
    abort();                                                            \
  }

static void CheckEqual(const char* expected, const char* v, size_t n) {
  if (expected == NULL && v == NULL) {
    // ok
  } else if (expected != NULL && v != NULL && n == strlen(expected) &&
             memcmp(expected, v, n) == 0) {
    // ok
    return;
  } else {
    fprintf(stderr, "%s: expected '%s', got '%s'\n",
            phase,
            (expected ? expected : "(null)"),
            (v ? v : "(null"));
    abort();
  }
}

static void Free(char** ptr) {
  if (*ptr) {
    free(*ptr);
    *ptr = NULL;
  }
}

static void CheckGet(
    kitdb_t* db,
    const kitdb_readoptions_t* options,
    const char* key,
    const char* expected) {
  char* err = NULL;
  size_t val_len;
  char* val;
  val = kitdb_get(db, options, key, strlen(key), &val_len, &err);
  CheckNoError(err);
  CheckEqual(expected, val, val_len);
  Free(&val);
}

static void CheckIter(kitdb_iterator_t* iter,
                      const char* key, const char* val) {
  size_t len;
  const char* str;
  str = kitdb_iter_key(iter, &len);
  CheckEqual(key, str, len);
  str = kitdb_iter_value(iter, &len);
  CheckEqual(val, str, len);
}

// Callback from kitdb_writebatch_iterate()
static void CheckPut(void* ptr,
                     const char* k, size_t klen,
                     const char* v, size_t vlen) {
  int* state = (int*) ptr;
  CheckCondition(*state < 2);
  switch (*state) {
    case 0:
      CheckEqual("bar", k, klen);
      CheckEqual("b", v, vlen);
      break;
    case 1:
      CheckEqual("box", k, klen);
      CheckEqual("c", v, vlen);
      break;
  }
  (*state)++;
}

// Callback from kitdb_writebatch_iterate()
static void CheckDel(void* ptr, const char* k, size_t klen) {
  int* state = (int*) ptr;
  CheckCondition(*state == 2);
  CheckEqual("bar", k, klen);
  (*state)++;
}

static void CmpDestroy(void* arg) { }

static int CmpCompare(void* arg, const char* a, size_t alen,
                      const char* b, size_t blen) {
  int n = (alen < blen) ? alen : blen;
  int r = memcmp(a, b, n);
  if (r == 0) {
    if (alen < blen) r = -1;
    else if (alen > blen) r = +1;
  }
  return r;
}

static const char* CmpName(void* arg) {
  return "foo";
}

// Custom filter policy
static uint8_t fake_filter_result = 1;
static void FilterDestroy(void* arg) { }
static const char* FilterName(void* arg) {
  return "TestFilter";
}
static char* FilterCreate(
    void* arg,
    const char* const* key_array, const size_t* key_length_array,
    int num_keys,
    size_t* filter_length) {
  *filter_length = 4;
  char* result = malloc(4);
  memcpy(result, "fake", 4);
  return result;
}
uint8_t FilterKeyMatch(void* arg, const char* key, size_t length,
                       const char* filter, size_t filter_length) {
  CheckCondition(filter_length == 4);
  CheckCondition(memcmp(filter, "fake", 4) == 0);
  return fake_filter_result;
}

int main(int argc, char** argv) {
  kitdb_t* db;
  kitdb_comparator_t* cmp;
  kitdb_cache_t* cache;
  kitdb_env_t* env;
  kitdb_options_t* options;
  kitdb_readoptions_t* roptions;
  kitdb_writeoptions_t* woptions;
  char* dbname;
  char* err = NULL;
  int run = -1;

  CheckCondition(kitdb_major_version() >= 1);
  CheckCondition(kitdb_minor_version() >= 1);

  StartPhase("create_objects");
  cmp = kitdb_comparator_create(NULL, CmpDestroy, CmpCompare, CmpName);
  env = kitdb_create_default_env();
  cache = kitdb_cache_create_lru(100000);
  dbname = kitdb_env_get_test_directory(env);
  CheckCondition(dbname != NULL);

  options = kitdb_options_create();
  kitdb_options_set_comparator(options, cmp);
  kitdb_options_set_error_if_exists(options, 1);
  kitdb_options_set_cache(options, cache);
  kitdb_options_set_env(options, env);
  kitdb_options_set_info_log(options, NULL);
  kitdb_options_set_write_buffer_size(options, 100000);
  kitdb_options_set_paranoid_checks(options, 1);
  kitdb_options_set_max_open_files(options, 10);
  kitdb_options_set_block_size(options, 1024);
  kitdb_options_set_block_restart_interval(options, 8);
  kitdb_options_set_max_file_size(options, 3 << 20);
  kitdb_options_set_compression(options, kitdb_no_compression);

  roptions = kitdb_readoptions_create();
  kitdb_readoptions_set_verify_checksums(roptions, 1);
  kitdb_readoptions_set_fill_cache(roptions, 0);

  woptions = kitdb_writeoptions_create();
  kitdb_writeoptions_set_sync(woptions, 1);

  StartPhase("destroy");
  kitdb_destroy_db(options, dbname, &err);
  Free(&err);

  StartPhase("open_error");
  db = kitdb_open(options, dbname, &err);
  CheckCondition(err != NULL);
  Free(&err);

  StartPhase("kitdb_free");
  db = kitdb_open(options, dbname, &err);
  CheckCondition(err != NULL);
  kitdb_free(err);
  err = NULL;

  StartPhase("open");
  kitdb_options_set_create_if_missing(options, 1);
  db = kitdb_open(options, dbname, &err);
  CheckNoError(err);
  CheckGet(db, roptions, "foo", NULL);

  StartPhase("put");
  kitdb_put(db, woptions, "foo", 3, "hello", 5, &err);
  CheckNoError(err);
  CheckGet(db, roptions, "foo", "hello");

  StartPhase("compactall");
  kitdb_compact_range(db, NULL, 0, NULL, 0);
  CheckGet(db, roptions, "foo", "hello");

  StartPhase("compactrange");
  kitdb_compact_range(db, "a", 1, "z", 1);
  CheckGet(db, roptions, "foo", "hello");

  StartPhase("writebatch");
  {
    kitdb_writebatch_t* wb = kitdb_writebatch_create();
    kitdb_writebatch_put(wb, "foo", 3, "a", 1);
    kitdb_writebatch_clear(wb);
    kitdb_writebatch_put(wb, "bar", 3, "b", 1);
    kitdb_writebatch_put(wb, "box", 3, "c", 1);

    kitdb_writebatch_t* wb2 = kitdb_writebatch_create();
    kitdb_writebatch_delete(wb2, "bar", 3);
    kitdb_writebatch_append(wb, wb2);
    kitdb_writebatch_destroy(wb2);

    kitdb_write(db, woptions, wb, &err);
    CheckNoError(err);
    CheckGet(db, roptions, "foo", "hello");
    CheckGet(db, roptions, "bar", NULL);
    CheckGet(db, roptions, "box", "c");

    int pos = 0;
    kitdb_writebatch_iterate(wb, &pos, CheckPut, CheckDel);
    CheckCondition(pos == 3);
    kitdb_writebatch_destroy(wb);
  }

  StartPhase("iter");
  {
    kitdb_iterator_t* iter = kitdb_create_iterator(db, roptions);
    CheckCondition(!kitdb_iter_valid(iter));
    kitdb_iter_seek_to_first(iter);
    CheckCondition(kitdb_iter_valid(iter));
    CheckIter(iter, "box", "c");
    kitdb_iter_next(iter);
    CheckIter(iter, "foo", "hello");
    kitdb_iter_prev(iter);
    CheckIter(iter, "box", "c");
    kitdb_iter_prev(iter);
    CheckCondition(!kitdb_iter_valid(iter));
    kitdb_iter_seek_to_last(iter);
    CheckIter(iter, "foo", "hello");
    kitdb_iter_seek(iter, "b", 1);
    CheckIter(iter, "box", "c");
    kitdb_iter_get_error(iter, &err);
    CheckNoError(err);
    kitdb_iter_destroy(iter);
  }

  StartPhase("approximate_sizes");
  {
    int i;
    int n = 20000;
    char keybuf[100];
    char valbuf[100];
    uint64_t sizes[2];
    const char* start[2] = { "a", "k00000000000000010000" };
    size_t start_len[2] = { 1, 21 };
    const char* limit[2] = { "k00000000000000010000", "z" };
    size_t limit_len[2] = { 21, 1 };
    kitdb_writeoptions_set_sync(woptions, 0);
    for (i = 0; i < n; i++) {
      snprintf(keybuf, sizeof(keybuf), "k%020d", i);
      snprintf(valbuf, sizeof(valbuf), "v%020d", i);
      kitdb_put(db, woptions, keybuf, strlen(keybuf), valbuf, strlen(valbuf),
                  &err);
      CheckNoError(err);
    }
    kitdb_approximate_sizes(db, 2, start, start_len, limit, limit_len, sizes);
    CheckCondition(sizes[0] > 0);
    CheckCondition(sizes[1] > 0);
  }

  StartPhase("property");
  {
    char* prop = kitdb_property_value(db, "nosuchprop");
    CheckCondition(prop == NULL);
    prop = kitdb_property_value(db, "kitdb.stats");
    CheckCondition(prop != NULL);
    Free(&prop);
  }

  StartPhase("snapshot");
  {
    const kitdb_snapshot_t* snap;
    snap = kitdb_create_snapshot(db);
    kitdb_delete(db, woptions, "foo", 3, &err);
    CheckNoError(err);
    kitdb_readoptions_set_snapshot(roptions, snap);
    CheckGet(db, roptions, "foo", "hello");
    kitdb_readoptions_set_snapshot(roptions, NULL);
    CheckGet(db, roptions, "foo", NULL);
    kitdb_release_snapshot(db, snap);
  }

  StartPhase("repair");
  {
    kitdb_close(db);
    kitdb_options_set_create_if_missing(options, 0);
    kitdb_options_set_error_if_exists(options, 0);
    kitdb_repair_db(options, dbname, &err);
    CheckNoError(err);
    db = kitdb_open(options, dbname, &err);
    CheckNoError(err);
    CheckGet(db, roptions, "foo", NULL);
    CheckGet(db, roptions, "bar", NULL);
    CheckGet(db, roptions, "box", "c");
    kitdb_options_set_create_if_missing(options, 1);
    kitdb_options_set_error_if_exists(options, 1);
  }

  StartPhase("filter");
  for (run = 0; run < 2; run++) {
    // First run uses custom filter, second run uses bloom filter
    CheckNoError(err);
    kitdb_filterpolicy_t* policy;
    if (run == 0) {
      policy = kitdb_filterpolicy_create(
          NULL, FilterDestroy, FilterCreate, FilterKeyMatch, FilterName);
    } else {
      policy = kitdb_filterpolicy_create_bloom(10);
    }

    // Create new database
    kitdb_close(db);
    kitdb_destroy_db(options, dbname, &err);
    kitdb_options_set_filter_policy(options, policy);
    db = kitdb_open(options, dbname, &err);
    CheckNoError(err);
    kitdb_put(db, woptions, "foo", 3, "foovalue", 8, &err);
    CheckNoError(err);
    kitdb_put(db, woptions, "bar", 3, "barvalue", 8, &err);
    CheckNoError(err);
    kitdb_compact_range(db, NULL, 0, NULL, 0);

    fake_filter_result = 1;
    CheckGet(db, roptions, "foo", "foovalue");
    CheckGet(db, roptions, "bar", "barvalue");
    if (phase == 0) {
      // Must not find value when custom filter returns false
      fake_filter_result = 0;
      CheckGet(db, roptions, "foo", NULL);
      CheckGet(db, roptions, "bar", NULL);
      fake_filter_result = 1;

      CheckGet(db, roptions, "foo", "foovalue");
      CheckGet(db, roptions, "bar", "barvalue");
    }
    kitdb_options_set_filter_policy(options, NULL);
    kitdb_filterpolicy_destroy(policy);
  }

  StartPhase("cleanup");
  kitdb_close(db);
  kitdb_options_destroy(options);
  kitdb_readoptions_destroy(roptions);
  kitdb_writeoptions_destroy(woptions);
  kitdb_free(dbname);
  kitdb_cache_destroy(cache);
  kitdb_comparator_destroy(cmp);
  kitdb_env_destroy(env);

  fprintf(stderr, "PASS\n");
  return 0;
}
