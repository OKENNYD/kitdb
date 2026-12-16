/* Copyright (c) 2011 The KitDB Authors. All rights reserved.
  Use of this source code is governed by a BSD-style license that can be
  found in the LICENSE file. See the AUTHORS file for names of contributors.

  C bindings for kitdb.  May be useful as a stable ABI that can be
  used by programs that keep kitdb in a shared library, or for
  a JNI api.

  Does not support:
  . getters for the option types
  . custom comparators that implement key shortening
  . custom iter, db, env, cache implementations using just the C bindings

  Some conventions:

  (1) We expose just opaque struct pointers and functions to clients.
  This allows us to change internal representations without having to
  recompile clients.

  (2) For simplicity, there is no equivalent to the Slice type.  Instead,
  the caller has to pass the pointer and length as separate
  arguments.

  (3) Errors are represented by a null-terminated c string.  NULL
  means no error.  All operations that can raise an error are passed
  a "char** errptr" as the last argument.  One of the following must
  be true on entry:
     *errptr == NULL
     *errptr points to a malloc()ed null-terminated error message
       (On Windows, *errptr must have been malloc()-ed by this library.)
  On success, a kitdb routine leaves *errptr unchanged.
  On failure, kitdb frees the old value of *errptr and
  set *errptr to a malloc()ed error message.

  (4) Bools have the type uint8_t (0 == false; rest == true)

  (5) All of the pointer arguments must be non-NULL.
*/

#ifndef STORAGE_KITDB_INCLUDE_C_H_
#define STORAGE_KITDB_INCLUDE_C_H_

#include <stdarg.h>
#include <stddef.h>
#include <stdint.h>

#include "kitdb/export.h"

#ifdef __cplusplus
extern "C" {
#endif

/* Exported types */

typedef struct kitdb_t kitdb_t;
typedef struct kitdb_cache_t kitdb_cache_t;
typedef struct kitdb_comparator_t kitdb_comparator_t;
typedef struct kitdb_env_t kitdb_env_t;
typedef struct kitdb_filelock_t kitdb_filelock_t;
typedef struct kitdb_filterpolicy_t kitdb_filterpolicy_t;
typedef struct kitdb_iterator_t kitdb_iterator_t;
typedef struct kitdb_logger_t kitdb_logger_t;
typedef struct kitdb_options_t kitdb_options_t;
typedef struct kitdb_randomfile_t kitdb_randomfile_t;
typedef struct kitdb_readoptions_t kitdb_readoptions_t;
typedef struct kitdb_seqfile_t kitdb_seqfile_t;
typedef struct kitdb_snapshot_t kitdb_snapshot_t;
typedef struct kitdb_writablefile_t kitdb_writablefile_t;
typedef struct kitdb_writebatch_t kitdb_writebatch_t;
typedef struct kitdb_writeoptions_t kitdb_writeoptions_t;

/* DB operations */

KITDB_EXPORT kitdb_t* kitdb_open(const kitdb_options_t* options,
                                       const char* name, char** errptr);

KITDB_EXPORT void kitdb_close(kitdb_t* db);

KITDB_EXPORT void kitdb_put(kitdb_t* db,
                                const kitdb_writeoptions_t* options,
                                const char* key, size_t keylen, const char* val,
                                size_t vallen, char** errptr);

KITDB_EXPORT void kitdb_delete(kitdb_t* db,
                                   const kitdb_writeoptions_t* options,
                                   const char* key, size_t keylen,
                                   char** errptr);

KITDB_EXPORT void kitdb_write(kitdb_t* db,
                                  const kitdb_writeoptions_t* options,
                                  kitdb_writebatch_t* batch, char** errptr);

/* Returns NULL if not found.  A malloc()ed array otherwise.
   Stores the length of the array in *vallen. */
KITDB_EXPORT char* kitdb_get(kitdb_t* db,
                                 const kitdb_readoptions_t* options,
                                 const char* key, size_t keylen, size_t* vallen,
                                 char** errptr);

KITDB_EXPORT kitdb_iterator_t* kitdb_create_iterator(
    kitdb_t* db, const kitdb_readoptions_t* options);

KITDB_EXPORT const kitdb_snapshot_t* kitdb_create_snapshot(kitdb_t* db);

KITDB_EXPORT void kitdb_release_snapshot(
    kitdb_t* db, const kitdb_snapshot_t* snapshot);

/* Returns NULL if property name is unknown.
   Else returns a pointer to a malloc()-ed null-terminated value. */
KITDB_EXPORT char* kitdb_property_value(kitdb_t* db,
                                            const char* propname);

KITDB_EXPORT void kitdb_approximate_sizes(
    kitdb_t* db, int num_ranges, const char* const* range_start_key,
    const size_t* range_start_key_len, const char* const* range_limit_key,
    const size_t* range_limit_key_len, uint64_t* sizes);

KITDB_EXPORT void kitdb_compact_range(kitdb_t* db, const char* start_key,
                                          size_t start_key_len,
                                          const char* limit_key,
                                          size_t limit_key_len);

/* Management operations */

KITDB_EXPORT void kitdb_destroy_db(const kitdb_options_t* options,
                                       const char* name, char** errptr);

KITDB_EXPORT void kitdb_repair_db(const kitdb_options_t* options,
                                      const char* name, char** errptr);

/* Iterator */

KITDB_EXPORT void kitdb_iter_destroy(kitdb_iterator_t*);
KITDB_EXPORT uint8_t kitdb_iter_valid(const kitdb_iterator_t*);
KITDB_EXPORT void kitdb_iter_seek_to_first(kitdb_iterator_t*);
KITDB_EXPORT void kitdb_iter_seek_to_last(kitdb_iterator_t*);
KITDB_EXPORT void kitdb_iter_seek(kitdb_iterator_t*, const char* k,
                                      size_t klen);
KITDB_EXPORT void kitdb_iter_next(kitdb_iterator_t*);
KITDB_EXPORT void kitdb_iter_prev(kitdb_iterator_t*);
KITDB_EXPORT const char* kitdb_iter_key(const kitdb_iterator_t*,
                                            size_t* klen);
KITDB_EXPORT const char* kitdb_iter_value(const kitdb_iterator_t*,
                                              size_t* vlen);
KITDB_EXPORT void kitdb_iter_get_error(const kitdb_iterator_t*,
                                           char** errptr);

/* Write batch */

KITDB_EXPORT kitdb_writebatch_t* kitdb_writebatch_create(void);
KITDB_EXPORT void kitdb_writebatch_destroy(kitdb_writebatch_t*);
KITDB_EXPORT void kitdb_writebatch_clear(kitdb_writebatch_t*);
KITDB_EXPORT void kitdb_writebatch_put(kitdb_writebatch_t*,
                                           const char* key, size_t klen,
                                           const char* val, size_t vlen);
KITDB_EXPORT void kitdb_writebatch_delete(kitdb_writebatch_t*,
                                              const char* key, size_t klen);
KITDB_EXPORT void kitdb_writebatch_iterate(
    const kitdb_writebatch_t*, void* state,
    void (*put)(void*, const char* k, size_t klen, const char* v, size_t vlen),
    void (*deleted)(void*, const char* k, size_t klen));
KITDB_EXPORT void kitdb_writebatch_append(
    kitdb_writebatch_t* destination, const kitdb_writebatch_t* source);

/* Options */

KITDB_EXPORT kitdb_options_t* kitdb_options_create(void);
KITDB_EXPORT void kitdb_options_destroy(kitdb_options_t*);
KITDB_EXPORT void kitdb_options_set_comparator(kitdb_options_t*,
                                                   kitdb_comparator_t*);
KITDB_EXPORT void kitdb_options_set_filter_policy(kitdb_options_t*,
                                                      kitdb_filterpolicy_t*);
KITDB_EXPORT void kitdb_options_set_create_if_missing(kitdb_options_t*,
                                                          uint8_t);
KITDB_EXPORT void kitdb_options_set_error_if_exists(kitdb_options_t*,
                                                        uint8_t);
KITDB_EXPORT void kitdb_options_set_paranoid_checks(kitdb_options_t*,
                                                        uint8_t);
KITDB_EXPORT void kitdb_options_set_env(kitdb_options_t*, kitdb_env_t*);
KITDB_EXPORT void kitdb_options_set_info_log(kitdb_options_t*,
                                                 kitdb_logger_t*);
KITDB_EXPORT void kitdb_options_set_write_buffer_size(kitdb_options_t*,
                                                          size_t);
KITDB_EXPORT void kitdb_options_set_max_open_files(kitdb_options_t*, int);
KITDB_EXPORT void kitdb_options_set_cache(kitdb_options_t*,
                                              kitdb_cache_t*);
KITDB_EXPORT void kitdb_options_set_block_size(kitdb_options_t*, size_t);
KITDB_EXPORT void kitdb_options_set_block_restart_interval(
    kitdb_options_t*, int);
KITDB_EXPORT void kitdb_options_set_max_file_size(kitdb_options_t*,
                                                      size_t);

enum { kitdb_no_compression = 0, kitdb_snappy_compression = 1 };
KITDB_EXPORT void kitdb_options_set_compression(kitdb_options_t*, int);

/* Comparator */

KITDB_EXPORT kitdb_comparator_t* kitdb_comparator_create(
    void* state, void (*destructor)(void*),
    int (*compare)(void*, const char* a, size_t alen, const char* b,
                   size_t blen),
    const char* (*name)(void*));
KITDB_EXPORT void kitdb_comparator_destroy(kitdb_comparator_t*);

/* Filter policy */

KITDB_EXPORT kitdb_filterpolicy_t* kitdb_filterpolicy_create(
    void* state, void (*destructor)(void*),
    char* (*create_filter)(void*, const char* const* key_array,
                           const size_t* key_length_array, int num_keys,
                           size_t* filter_length),
    uint8_t (*key_may_match)(void*, const char* key, size_t length,
                             const char* filter, size_t filter_length),
    const char* (*name)(void*));
KITDB_EXPORT void kitdb_filterpolicy_destroy(kitdb_filterpolicy_t*);

KITDB_EXPORT kitdb_filterpolicy_t* kitdb_filterpolicy_create_bloom(
    int bits_per_key);

/* Read options */

KITDB_EXPORT kitdb_readoptions_t* kitdb_readoptions_create(void);
KITDB_EXPORT void kitdb_readoptions_destroy(kitdb_readoptions_t*);
KITDB_EXPORT void kitdb_readoptions_set_verify_checksums(
    kitdb_readoptions_t*, uint8_t);
KITDB_EXPORT void kitdb_readoptions_set_fill_cache(kitdb_readoptions_t*,
                                                       uint8_t);
KITDB_EXPORT void kitdb_readoptions_set_snapshot(kitdb_readoptions_t*,
                                                     const kitdb_snapshot_t*);

/* Write options */

KITDB_EXPORT kitdb_writeoptions_t* kitdb_writeoptions_create(void);
KITDB_EXPORT void kitdb_writeoptions_destroy(kitdb_writeoptions_t*);
KITDB_EXPORT void kitdb_writeoptions_set_sync(kitdb_writeoptions_t*,
                                                  uint8_t);

/* Cache */

KITDB_EXPORT kitdb_cache_t* kitdb_cache_create_lru(size_t capacity);
KITDB_EXPORT void kitdb_cache_destroy(kitdb_cache_t* cache);

/* Env */

KITDB_EXPORT kitdb_env_t* kitdb_create_default_env(void);
KITDB_EXPORT void kitdb_env_destroy(kitdb_env_t*);

/* If not NULL, the returned buffer must be released using kitdb_free(). */
KITDB_EXPORT char* kitdb_env_get_test_directory(kitdb_env_t*);

/* Utility */

/* Calls free(ptr).
   REQUIRES: ptr was malloc()-ed and returned by one of the routines
   in this file.  Note that in certain cases (typically on Windows), you
   may need to call this routine instead of free(ptr) to dispose of
   malloc()-ed memory returned by this library. */
KITDB_EXPORT void kitdb_free(void* ptr);

/* Return the major version number for this release. */
KITDB_EXPORT int kitdb_major_version(void);

/* Return the minor version number for this release. */
KITDB_EXPORT int kitdb_minor_version(void);

#ifdef __cplusplus
} /* end extern "C" */
#endif

#endif /* STORAGE_KITDB_INCLUDE_C_H_ */
