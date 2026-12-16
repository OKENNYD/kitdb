// KitDB Node-API Native Binding (Production Edition)
// Directly wraps the rebranded C++ kitdb::DB LSM-tree storage engine with:
// - Synchronous & Asynchronous (libuv threadpool) operations
// - Consistent Point-in-Time Snapshots
// - Integrity verification (checksummed full scan), compaction & LSM properties

#define NAPI_VERSION 6
#include <node_api.h>

#include <atomic>
#include <cstdint>
#include <cstring>
#include <memory>
#include <mutex>
#include <shared_mutex>
#include <string>
#include <vector>

#include "kitdb/db.h"
#include "kitdb/iterator.h"
#include "kitdb/options.h"
#include "kitdb/slice.h"
#include "kitdb/status.h"
#include "kitdb/write_batch.h"

namespace {

struct DBState {
  std::shared_mutex rw_mutex;
  kitdb::DB* db = nullptr;
  bool closed = false;

  ~DBState() {
    std::unique_lock<std::shared_mutex> lock(rw_mutex);
    if (db != nullptr) {
      delete db;
      db = nullptr;
    }
    closed = true;
  }
};

struct DBHandleWrapper {
  std::shared_ptr<DBState> state;
};

struct SnapshotWrapper {
  std::shared_ptr<DBState> state;
  const kitdb::Snapshot* snapshot = nullptr;
  bool released = false;

  void Release() {
    if (released || !state) return;
    std::shared_lock<std::shared_mutex> lock(state->rw_mutex);
    if (!state->closed && state->db != nullptr && snapshot != nullptr) {
      state->db->ReleaseSnapshot(snapshot);
    }
    snapshot = nullptr;
    released = true;
  }

  ~SnapshotWrapper() { Release(); }
};

void FinalizeDBHandle(napi_env /*env*/, void* data, void* /*hint*/) {
  delete static_cast<DBHandleWrapper*>(data);
}

void FinalizeSnapshot(napi_env /*env*/, void* data, void* /*hint*/) {
  delete static_cast<SnapshotWrapper*>(data);
}

bool ThrowError(napi_env env, const char* code, const std::string& msg) {
  napi_throw_error(env, code, msg.c_str());
  return false;
}

napi_value CreateError(napi_env env, const char* code, const std::string& msg) {
  napi_value codeVal, msgVal, errVal;
  napi_create_string_utf8(env, code, NAPI_AUTO_LENGTH, &codeVal);
  napi_create_string_utf8(env, msg.data(), msg.size(), &msgVal);
  napi_create_error(env, codeVal, msgVal, &errVal);
  return errVal;
}

bool GetStringArg(napi_env env, napi_value val, std::string* out) {
  napi_valuetype type;
  if (napi_typeof(env, val, &type) != napi_ok || type != napi_string) {
    return false;
  }
  size_t len = 0;
  if (napi_get_value_string_utf8(env, val, nullptr, 0, &len) != napi_ok) {
    return false;
  }
  out->resize(len);
  if (len > 0) {
    if (napi_get_value_string_utf8(env, val, &(*out)[0], len + 1, &len) !=
        napi_ok) {
      return false;
    }
  }
  return true;
}

bool GetBoolProp(napi_env env, napi_value obj, const char* key, bool* out) {
  bool has = false;
  if (napi_has_named_property(env, obj, key, &has) != napi_ok || !has) {
    return false;
  }
  napi_value val;
  if (napi_get_named_property(env, obj, key, &val) != napi_ok) return false;
  napi_valuetype type;
  if (napi_typeof(env, val, &type) != napi_ok || type != napi_boolean) {
    return false;
  }
  return napi_get_value_bool(env, val, out) == napi_ok;
}

bool GetInt64Prop(napi_env env, napi_value obj, const char* key, int64_t* out) {
  bool has = false;
  if (napi_has_named_property(env, obj, key, &has) != napi_ok || !has) {
    return false;
  }
  napi_value val;
  if (napi_get_named_property(env, obj, key, &val) != napi_ok) return false;
  napi_valuetype type;
  if (napi_typeof(env, val, &type) != napi_ok || type != napi_number) {
    return false;
  }
  return napi_get_value_int64(env, val, out) == napi_ok;
}

bool GetStringProp(napi_env env, napi_value obj, const char* key,
                   std::string* out) {
  bool has = false;
  if (napi_has_named_property(env, obj, key, &has) != napi_ok || !has) {
    return false;
  }
  napi_value val;
  if (napi_get_named_property(env, obj, key, &val) != napi_ok) return false;
  return GetStringArg(env, val, out);
}

std::shared_ptr<DBState> UnwrapState(napi_env env, napi_value arg) {
  void* ptr = nullptr;
  if (napi_get_value_external(env, arg, &ptr) != napi_ok || ptr == nullptr) {
    ThrowError(env, "KITDB_INVALID_HANDLE", "Invalid KitDB handle");
    return nullptr;
  }
  auto* wrapper = static_cast<DBHandleWrapper*>(ptr);
  if (!wrapper->state) {
    ThrowError(env, "KITDB_CLOSED", "KitDB instance is closed");
    return nullptr;
  }
  return wrapper->state;
}

SnapshotWrapper* UnwrapSnapshot(napi_env env, napi_value arg) {
  void* ptr = nullptr;
  if (napi_get_value_external(env, arg, &ptr) != napi_ok || ptr == nullptr) {
    ThrowError(env, "KITDB_INVALID_SNAPSHOT", "Invalid KitDB snapshot handle");
    return nullptr;
  }
  auto* wrapper = static_cast<SnapshotWrapper*>(ptr);
  if (wrapper->released || !wrapper->state || wrapper->snapshot == nullptr) {
    ThrowError(env, "KITDB_SNAPSHOT_RELEASED", "KitDB snapshot is released");
    return nullptr;
  }
  return wrapper;
}

struct ScanParams {
  std::string prefix, gte, gt, lte, lt;
  bool hasPrefix = false, hasGte = false, hasGt = false, hasLte = false,
       hasLt = false;
  bool reverse = false;
  bool verifyChecksums = false;
  int64_t limit = -1;
};

struct KVItem {
  std::string key;
  std::string value;
};

ScanParams ParseScanParams(napi_env env, napi_value optArg) {
  ScanParams p;
  napi_valuetype optType;
  if (napi_typeof(env, optArg, &optType) == napi_ok && optType == napi_object) {
    p.hasPrefix = GetStringProp(env, optArg, "prefix", &p.prefix);
    p.hasGte = GetStringProp(env, optArg, "gte", &p.gte);
    p.hasGt = GetStringProp(env, optArg, "gt", &p.gt);
    p.hasLte = GetStringProp(env, optArg, "lte", &p.lte);
    p.hasLt = GetStringProp(env, optArg, "lt", &p.lt);
    GetBoolProp(env, optArg, "reverse", &p.reverse);
    GetBoolProp(env, optArg, "verifyChecksums", &p.verifyChecksums);
    GetInt64Prop(env, optArg, "limit", &p.limit);
  }
  return p;
}

kitdb::Status ExecuteScan(kitdb::DB* db, const kitdb::Snapshot* snapshot,
                          const ScanParams& p, std::vector<KVItem>* out) {
  kitdb::ReadOptions ropts;
  ropts.snapshot = snapshot;
  ropts.verify_checksums = p.verifyChecksums;
  std::unique_ptr<kitdb::Iterator> it(db->NewIterator(ropts));

  auto matchesBounds = [&](const std::string& k) -> bool {
    if (p.hasPrefix &&
        (k.size() < p.prefix.size() ||
         k.compare(0, p.prefix.size(), p.prefix) != 0)) {
      return false;
    }
    if (p.hasGte && k < p.gte) return false;
    if (p.hasGt && k <= p.gt) return false;
    if (p.hasLte && k > p.lte) return false;
    if (p.hasLt && k >= p.lt) return false;
    return true;
  };

  if (!p.reverse) {
    if (p.hasGte) {
      it->Seek(p.gte);
    } else if (p.hasGt) {
      it->Seek(p.gt);
      if (it->Valid() && it->key().ToString() == p.gt) {
        it->Next();
      }
    } else if (p.hasPrefix) {
      it->Seek(p.prefix);
    } else {
      it->SeekToFirst();
    }

    for (; it->Valid(); it->Next()) {
      if (p.limit >= 0 && static_cast<int64_t>(out->size()) >= p.limit) break;
      std::string k = it->key().ToString();

      if (p.hasPrefix &&
          (k.size() < p.prefix.size() ||
           k.compare(0, p.prefix.size(), p.prefix) != 0)) {
        break;
      }
      if (p.hasLte && k > p.lte) break;
      if (p.hasLt && k >= p.lt) break;

      if (!matchesBounds(k)) continue;
      out->push_back({std::move(k), it->value().ToString()});
    }
  } else {
    if (p.hasLte) {
      it->Seek(p.lte);
      if (!it->Valid()) {
        it->SeekToLast();
      } else if (it->key().ToString() > p.lte) {
        it->Prev();
      }
    } else if (p.hasLt) {
      it->Seek(p.lt);
      if (!it->Valid()) {
        it->SeekToLast();
      } else {
        it->Prev();
      }
    } else {
      it->SeekToLast();
    }

    for (; it->Valid(); it->Prev()) {
      if (p.limit >= 0 && static_cast<int64_t>(out->size()) >= p.limit) break;
      std::string k = it->key().ToString();

      if (p.hasGte && k < p.gte) break;
      if (p.hasGt && k <= p.gt) break;
      if (p.hasPrefix && k < p.prefix) break;

      if (!matchesBounds(k)) continue;
      out->push_back({std::move(k), it->value().ToString()});
    }
  }

  return it->status();
}

napi_value KVListToJSArray(napi_env env, const std::vector<KVItem>& items) {
  napi_value arr;
  napi_create_array_with_length(env, items.size(), &arr);
  for (size_t i = 0; i < items.size(); ++i) {
    napi_value entry, kVal, vVal;
    napi_create_object(env, &entry);
    napi_create_string_utf8(env, items[i].key.data(), items[i].key.size(),
                            &kVal);
    napi_create_string_utf8(env, items[i].value.data(), items[i].value.size(),
                            &vVal);
    napi_set_named_property(env, entry, "key", kVal);
    napi_set_named_property(env, entry, "value", vVal);
    napi_set_element(env, arr, static_cast<uint32_t>(i), entry);
  }
  return arr;
}

struct BatchEntry {
  bool isPut;
  std::string key;
  std::string value;
};

bool ParseBatchOps(napi_env env, napi_value arrArg,
                   std::vector<BatchEntry>* out) {
  bool isArray = false;
  if (napi_is_array(env, arrArg, &isArray) != napi_ok || !isArray) {
    ThrowError(env, "KITDB_BAD_ARGS", "ops must be an array");
    return false;
  }
  uint32_t len = 0;
  napi_get_array_length(env, arrArg, &len);
  out->reserve(len);
  for (uint32_t i = 0; i < len; ++i) {
    napi_value item;
    if (napi_get_element(env, arrArg, i, &item) != napi_ok) {
      ThrowError(env, "KITDB_BAD_ARGS", "Failed to read batch operation");
      return false;
    }
    std::string opType, key;
    if (!GetStringProp(env, item, "type", &opType) ||
        !GetStringProp(env, item, "key", &key)) {
      ThrowError(env, "KITDB_BAD_ARGS",
                 "Batch operation requires string 'type' and 'key'");
      return false;
    }
    if (opType == "put") {
      std::string value;
      if (!GetStringProp(env, item, "value", &value)) {
        ThrowError(env, "KITDB_BAD_ARGS",
                   "Batch 'put' operation requires string 'value'");
        return false;
      }
      out->push_back({true, std::move(key), std::move(value)});
    } else if (opType == "del") {
      out->push_back({false, std::move(key), ""});
    } else {
      ThrowError(env, "KITDB_BAD_ARGS",
                 "Batch operation 'type' must be 'put' or 'del'");
      return false;
    }
  }
  return true;
}

// ---- Synchronous Core Methods ----

napi_value MethodOpen(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value args[2];
  napi_get_cb_info(env, info, &argc, args, nullptr, nullptr);

  if (argc < 1) {
    ThrowError(env, "KITDB_BAD_ARGS", "open(path, options?) requires a path");
    return nullptr;
  }

  std::string path;
  if (!GetStringArg(env, args[0], &path)) {
    ThrowError(env, "KITDB_BAD_ARGS", "Database path must be a string");
    return nullptr;
  }

  kitdb::Options opts;
  opts.create_if_missing = true;

  if (argc >= 2) {
    napi_valuetype optType;
    if (napi_typeof(env, args[1], &optType) == napi_ok &&
        optType == napi_object) {
      bool bval = false;
      int64_t ival = 0;
      if (GetBoolProp(env, args[1], "createIfMissing", &bval)) {
        opts.create_if_missing = bval;
      }
      if (GetBoolProp(env, args[1], "errorIfExists", &bval)) {
        opts.error_if_exists = bval;
      }
      if (GetBoolProp(env, args[1], "paranoidChecks", &bval)) {
        opts.paranoid_checks = bval;
      }
      if (GetInt64Prop(env, args[1], "writeBufferSize", &ival) && ival > 0) {
        opts.write_buffer_size = static_cast<size_t>(ival);
      }
      if (GetInt64Prop(env, args[1], "maxOpenFiles", &ival) && ival > 0) {
        opts.max_open_files = static_cast<int>(ival);
      }
      if (GetInt64Prop(env, args[1], "blockSize", &ival) && ival > 0) {
        opts.block_size = static_cast<size_t>(ival);
      }
    }
  }

  kitdb::DB* db = nullptr;
  kitdb::Status s = kitdb::DB::Open(opts, path, &db);
  if (!s.ok()) {
    ThrowError(env, "KITDB_OPEN_ERROR", s.ToString());
    return nullptr;
  }

  auto state = std::make_shared<DBState>();
  state->db = db;
  state->closed = false;

  auto* wrapper = new DBHandleWrapper{std::move(state)};
  napi_value external;
  if (napi_create_external(env, wrapper, FinalizeDBHandle, nullptr,
                           &external) != napi_ok) {
    delete wrapper;
    ThrowError(env, "KITDB_INTERNAL", "Failed to wrap KitDB handle");
    return nullptr;
  }
  return external;
}

napi_value MethodClose(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value args[1];
  napi_get_cb_info(env, info, &argc, args, nullptr, nullptr);

  if (argc >= 1) {
    void* ptr = nullptr;
    if (napi_get_value_external(env, args[0], &ptr) == napi_ok &&
        ptr != nullptr) {
      auto* wrapper = static_cast<DBHandleWrapper*>(ptr);
      if (wrapper->state) {
        std::unique_lock<std::shared_mutex> lock(wrapper->state->rw_mutex);
        if (!wrapper->state->closed && wrapper->state->db != nullptr) {
          delete wrapper->state->db;
          wrapper->state->db = nullptr;
          wrapper->state->closed = true;
        }
      }
    }
  }

  napi_value undef;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value MethodPut(napi_env env, napi_callback_info info) {
  size_t argc = 4;
  napi_value args[4];
  napi_get_cb_info(env, info, &argc, args, nullptr, nullptr);

  if (argc < 3) {
    ThrowError(env, "KITDB_BAD_ARGS", "put(handle, key, value) requires 3 args");
    return nullptr;
  }
  auto state = UnwrapState(env, args[0]);
  if (!state) return nullptr;

  std::string key, value;
  if (!GetStringArg(env, args[1], &key) ||
      !GetStringArg(env, args[2], &value)) {
    ThrowError(env, "KITDB_BAD_ARGS", "key and value must be strings");
    return nullptr;
  }

  kitdb::WriteOptions wopts;
  if (argc >= 4) {
    bool sync = false;
    if (napi_get_value_bool(env, args[3], &sync) == napi_ok) {
      wopts.sync = sync;
    }
  }

  std::shared_lock<std::shared_mutex> lock(state->rw_mutex);
  if (state->closed || state->db == nullptr) {
    ThrowError(env, "KITDB_CLOSED", "KitDB instance is closed");
    return nullptr;
  }

  kitdb::Status s = state->db->Put(wopts, key, value);
  if (!s.ok()) {
    ThrowError(env, "KITDB_PUT_ERROR", s.ToString());
    return nullptr;
  }

  napi_value undef;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value MethodGet(napi_env env, napi_callback_info info) {
  size_t argc = 3;
  napi_value args[3];
  napi_get_cb_info(env, info, &argc, args, nullptr, nullptr);

  if (argc < 2) {
    ThrowError(env, "KITDB_BAD_ARGS", "get(handle, key) requires 2 args");
    return nullptr;
  }
  auto state = UnwrapState(env, args[0]);
  if (!state) return nullptr;

  std::string key;
  if (!GetStringArg(env, args[1], &key)) {
    ThrowError(env, "KITDB_BAD_ARGS", "key must be a string");
    return nullptr;
  }

  kitdb::ReadOptions ropts;
  if (argc >= 3) {
    bool verify = false;
    if (napi_get_value_bool(env, args[2], &verify) == napi_ok) {
      ropts.verify_checksums = verify;
    }
  }

  std::shared_lock<std::shared_mutex> lock(state->rw_mutex);
  if (state->closed || state->db == nullptr) {
    ThrowError(env, "KITDB_CLOSED", "KitDB instance is closed");
    return nullptr;
  }

  std::string value;
  kitdb::Status s = state->db->Get(ropts, key, &value);
  if (s.IsNotFound()) {
    napi_value nullVal;
    napi_get_null(env, &nullVal);
    return nullVal;
  }
  if (!s.ok()) {
    ThrowError(env, "KITDB_GET_ERROR", s.ToString());
    return nullptr;
  }

  napi_value result;
  napi_create_string_utf8(env, value.data(), value.size(), &result);
  return result;
}

napi_value MethodDel(napi_env env, napi_callback_info info) {
  size_t argc = 3;
  napi_value args[3];
  napi_get_cb_info(env, info, &argc, args, nullptr, nullptr);

  if (argc < 2) {
    ThrowError(env, "KITDB_BAD_ARGS", "del(handle, key) requires 2 args");
    return nullptr;
  }
  auto state = UnwrapState(env, args[0]);
  if (!state) return nullptr;

  std::string key;
  if (!GetStringArg(env, args[1], &key)) {
    ThrowError(env, "KITDB_BAD_ARGS", "key must be a string");
    return nullptr;
  }

  kitdb::WriteOptions wopts;
  if (argc >= 3) {
    bool sync = false;
    if (napi_get_value_bool(env, args[2], &sync) == napi_ok) {
      wopts.sync = sync;
    }
  }

  std::shared_lock<std::shared_mutex> lock(state->rw_mutex);
  if (state->closed || state->db == nullptr) {
    ThrowError(env, "KITDB_CLOSED", "KitDB instance is closed");
    return nullptr;
  }

  kitdb::Status s = state->db->Delete(wopts, key);
  if (!s.ok()) {
    ThrowError(env, "KITDB_DEL_ERROR", s.ToString());
    return nullptr;
  }

  napi_value undef;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value MethodBatch(napi_env env, napi_callback_info info) {
  size_t argc = 3;
  napi_value args[3];
  napi_get_cb_info(env, info, &argc, args, nullptr, nullptr);

  if (argc < 2) {
    ThrowError(env, "KITDB_BAD_ARGS", "batch(handle, ops) requires 2 args");
    return nullptr;
  }
  auto state = UnwrapState(env, args[0]);
  if (!state) return nullptr;

  std::vector<BatchEntry> ops;
  if (!ParseBatchOps(env, args[1], &ops)) return nullptr;

  kitdb::WriteOptions wopts;
  if (argc >= 3) {
    bool sync = false;
    if (napi_get_value_bool(env, args[2], &sync) == napi_ok) {
      wopts.sync = sync;
    }
  }

  kitdb::WriteBatch batch;
  for (const auto& op : ops) {
    if (op.isPut) batch.Put(op.key, op.value);
    else batch.Delete(op.key);
  }

  std::shared_lock<std::shared_mutex> lock(state->rw_mutex);
  if (state->closed || state->db == nullptr) {
    ThrowError(env, "KITDB_CLOSED", "KitDB instance is closed");
    return nullptr;
  }

  kitdb::Status s = state->db->Write(wopts, &batch);
  if (!s.ok()) {
    ThrowError(env, "KITDB_BATCH_ERROR", s.ToString());
    return nullptr;
  }

  napi_value undef;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value MethodScan(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value args[2];
  napi_get_cb_info(env, info, &argc, args, nullptr, nullptr);

  if (argc < 1) {
    ThrowError(env, "KITDB_BAD_ARGS", "scan(handle, options?) requires handle");
    return nullptr;
  }
  auto state = UnwrapState(env, args[0]);
  if (!state) return nullptr;

  ScanParams params;
  if (argc >= 2) {
    params = ParseScanParams(env, args[1]);
  }

  std::vector<KVItem> items;
  {
    std::shared_lock<std::shared_mutex> lock(state->rw_mutex);
    if (state->closed || state->db == nullptr) {
      ThrowError(env, "KITDB_CLOSED", "KitDB instance is closed");
      return nullptr;
    }
    kitdb::Status s = ExecuteScan(state->db, nullptr, params, &items);
    if (!s.ok()) {
      ThrowError(env, "KITDB_SCAN_ERROR", s.ToString());
      return nullptr;
    }
  }

  return KVListToJSArray(env, items);
}

// ---- Snapshots ----

napi_value MethodCreateSnapshot(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value args[1];
  napi_get_cb_info(env, info, &argc, args, nullptr, nullptr);

  if (argc < 1) {
    ThrowError(env, "KITDB_BAD_ARGS", "createSnapshot(handle) requires handle");
    return nullptr;
  }
  auto state = UnwrapState(env, args[0]);
  if (!state) return nullptr;

  std::shared_lock<std::shared_mutex> lock(state->rw_mutex);
  if (state->closed || state->db == nullptr) {
    ThrowError(env, "KITDB_CLOSED", "KitDB instance is closed");
    return nullptr;
  }

  const kitdb::Snapshot* snap = state->db->GetSnapshot();
  auto* wrapper = new SnapshotWrapper{state, snap, false};

  napi_value ext;
  if (napi_create_external(env, wrapper, FinalizeSnapshot, nullptr, &ext) !=
      napi_ok) {
    delete wrapper;
    ThrowError(env, "KITDB_INTERNAL", "Failed to wrap KitDB snapshot");
    return nullptr;
  }
  return ext;
}

napi_value MethodReleaseSnapshot(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value args[1];
  napi_get_cb_info(env, info, &argc, args, nullptr, nullptr);

  if (argc >= 1) {
    void* ptr = nullptr;
    if (napi_get_value_external(env, args[0], &ptr) == napi_ok &&
        ptr != nullptr) {
      static_cast<SnapshotWrapper*>(ptr)->Release();
    }
  }

  napi_value undef;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value MethodGetSnapshot(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value args[2];
  napi_get_cb_info(env, info, &argc, args, nullptr, nullptr);

  if (argc < 2) {
    ThrowError(env, "KITDB_BAD_ARGS", "getSnapshot(snap, key) requires 2 args");
    return nullptr;
  }
  auto* snap = UnwrapSnapshot(env, args[0]);
  if (!snap) return nullptr;

  std::string key;
  if (!GetStringArg(env, args[1], &key)) {
    ThrowError(env, "KITDB_BAD_ARGS", "key must be a string");
    return nullptr;
  }

  std::shared_lock<std::shared_mutex> lock(snap->state->rw_mutex);
  if (snap->state->closed || snap->state->db == nullptr) {
    ThrowError(env, "KITDB_CLOSED", "KitDB instance is closed");
    return nullptr;
  }

  kitdb::ReadOptions ropts;
  ropts.snapshot = snap->snapshot;
  std::string value;
  kitdb::Status s = snap->state->db->Get(ropts, key, &value);
  if (s.IsNotFound()) {
    napi_value nullVal;
    napi_get_null(env, &nullVal);
    return nullVal;
  }
  if (!s.ok()) {
    ThrowError(env, "KITDB_GET_ERROR", s.ToString());
    return nullptr;
  }

  napi_value result;
  napi_create_string_utf8(env, value.data(), value.size(), &result);
  return result;
}

napi_value MethodScanSnapshot(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value args[2];
  napi_get_cb_info(env, info, &argc, args, nullptr, nullptr);

  if (argc < 1) {
    ThrowError(env, "KITDB_BAD_ARGS", "scanSnapshot(snap, opts?) requires snap");
    return nullptr;
  }
  auto* snap = UnwrapSnapshot(env, args[0]);
  if (!snap) return nullptr;

  ScanParams params;
  if (argc >= 2) {
    params = ParseScanParams(env, args[1]);
  }

  std::vector<KVItem> items;
  {
    std::shared_lock<std::shared_mutex> lock(snap->state->rw_mutex);
    if (snap->state->closed || snap->state->db == nullptr) {
      ThrowError(env, "KITDB_CLOSED", "KitDB instance is closed");
      return nullptr;
    }
    kitdb::Status s =
        ExecuteScan(snap->state->db, snap->snapshot, params, &items);
    if (!s.ok()) {
      ThrowError(env, "KITDB_SCAN_ERROR", s.ToString());
      return nullptr;
    }
  }

  return KVListToJSArray(env, items);
}

// ---- Properties, Compaction, Integrity Verification ----

napi_value MethodGetProperty(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value args[2];
  napi_get_cb_info(env, info, &argc, args, nullptr, nullptr);

  if (argc < 2) {
    ThrowError(env, "KITDB_BAD_ARGS", "getProperty(handle, prop) requires 2 args");
    return nullptr;
  }
  auto state = UnwrapState(env, args[0]);
  if (!state) return nullptr;

  std::string prop;
  if (!GetStringArg(env, args[1], &prop)) {
    ThrowError(env, "KITDB_BAD_ARGS", "property name must be a string");
    return nullptr;
  }

  std::shared_lock<std::shared_mutex> lock(state->rw_mutex);
  if (state->closed || state->db == nullptr) {
    ThrowError(env, "KITDB_CLOSED", "KitDB instance is closed");
    return nullptr;
  }

  std::string value;
  if (!state->db->GetProperty(prop, &value)) {
    napi_value nullVal;
    napi_get_null(env, &nullVal);
    return nullVal;
  }

  napi_value res;
  napi_create_string_utf8(env, value.data(), value.size(), &res);
  return res;
}

napi_value MethodCompactRange(napi_env env, napi_callback_info info) {
  size_t argc = 3;
  napi_value args[3];
  napi_get_cb_info(env, info, &argc, args, nullptr, nullptr);

  if (argc < 1) {
    ThrowError(env, "KITDB_BAD_ARGS", "compactRange(handle, start?, end?)");
    return nullptr;
  }
  auto state = UnwrapState(env, args[0]);
  if (!state) return nullptr;

  std::string startStr, endStr;
  bool hasStart = (argc >= 2) && GetStringArg(env, args[1], &startStr);
  bool hasEnd = (argc >= 3) && GetStringArg(env, args[2], &endStr);

  std::shared_lock<std::shared_mutex> lock(state->rw_mutex);
  if (state->closed || state->db == nullptr) {
    ThrowError(env, "KITDB_CLOSED", "KitDB instance is closed");
    return nullptr;
  }

  kitdb::Slice sSlice(startStr), eSlice(endStr);
  state->db->CompactRange(hasStart ? &sSlice : nullptr,
                          hasEnd ? &eSlice : nullptr);

  napi_value undef;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value MethodVerifyIntegrity(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value args[1];
  napi_get_cb_info(env, info, &argc, args, nullptr, nullptr);

  if (argc < 1) {
    ThrowError(env, "KITDB_BAD_ARGS", "verifyIntegrity(handle) requires handle");
    return nullptr;
  }
  auto state = UnwrapState(env, args[0]);
  if (!state) return nullptr;

  uint64_t keysVerified = 0;
  kitdb::Status status;
  {
    std::shared_lock<std::shared_mutex> lock(state->rw_mutex);
    if (state->closed || state->db == nullptr) {
      ThrowError(env, "KITDB_CLOSED", "KitDB instance is closed");
      return nullptr;
    }
    kitdb::ReadOptions ropts;
    ropts.verify_checksums = true;
    ropts.fill_cache = false;
    std::unique_ptr<kitdb::Iterator> it(state->db->NewIterator(ropts));
    for (it->SeekToFirst(); it->Valid(); it->Next()) {
      ++keysVerified;
    }
    status = it->status();
  }

  napi_value obj, okVal, countVal;
  napi_create_object(env, &obj);
  napi_get_boolean(env, status.ok(), &okVal);
  napi_create_int64(env, static_cast<int64_t>(keysVerified), &countVal);
  napi_set_named_property(env, obj, "ok", okVal);
  napi_set_named_property(env, obj, "keysVerified", countVal);
  if (!status.ok()) {
    std::string errStr = status.ToString();
    napi_value errVal;
    napi_create_string_utf8(env, errStr.data(), errStr.size(), &errVal);
    napi_set_named_property(env, obj, "error", errVal);
  }
  return obj;
}

// ---- Async Workers (Non-Blocking libuv Threadpool) ----

struct BatchAsyncWork {
  napi_async_work work = nullptr;
  napi_deferred deferred = nullptr;
  std::shared_ptr<DBState> state;
  std::vector<BatchEntry> ops;
  bool sync = false;
  bool ok = true;
  std::string errCode;
  std::string errMsg;
};

void ExecuteBatchAsync(napi_env /*env*/, void* data) {
  auto* w = static_cast<BatchAsyncWork*>(data);
  std::shared_lock<std::shared_mutex> lock(w->state->rw_mutex);
  if (w->state->closed || w->state->db == nullptr) {
    w->ok = false;
    w->errCode = "KITDB_CLOSED";
    w->errMsg = "KitDB instance is closed";
    return;
  }
  kitdb::WriteBatch batch;
  for (const auto& op : w->ops) {
    if (op.isPut) batch.Put(op.key, op.value);
    else batch.Delete(op.key);
  }
  kitdb::WriteOptions wopts;
  wopts.sync = w->sync;
  kitdb::Status s = w->state->db->Write(wopts, &batch);
  if (!s.ok()) {
    w->ok = false;
    w->errCode = "KITDB_BATCH_ERROR";
    w->errMsg = s.ToString();
  }
}

void CompleteBatchAsync(napi_env env, napi_status /*status*/, void* data) {
  auto* w = static_cast<BatchAsyncWork*>(data);
  if (w->ok) {
    napi_value undef;
    napi_get_undefined(env, &undef);
    napi_resolve_deferred(env, w->deferred, undef);
  } else {
    napi_reject_deferred(env, w->deferred,
                         CreateError(env, w->errCode.c_str(), w->errMsg));
  }
  napi_delete_async_work(env, w->work);
  delete w;
}

napi_value MethodBatchAsync(napi_env env, napi_callback_info info) {
  size_t argc = 3;
  napi_value args[3];
  napi_get_cb_info(env, info, &argc, args, nullptr, nullptr);

  if (argc < 2) {
    ThrowError(env, "KITDB_BAD_ARGS", "batchAsync(handle, ops, sync?)");
    return nullptr;
  }
  auto state = UnwrapState(env, args[0]);
  if (!state) return nullptr;

  auto* w = new BatchAsyncWork();
  w->state = std::move(state);
  if (!ParseBatchOps(env, args[1], &w->ops)) {
    delete w;
    return nullptr;
  }
  if (argc >= 3) {
    napi_get_value_bool(env, args[2], &w->sync);
  }

  napi_value promise, resourceName;
  napi_create_promise(env, &w->deferred, &promise);
  napi_create_string_utf8(env, "kitdb.batchAsync", NAPI_AUTO_LENGTH,
                          &resourceName);
  napi_create_async_work(env, nullptr, resourceName, ExecuteBatchAsync,
                         CompleteBatchAsync, w, &w->work);
  napi_queue_async_work(env, w->work);
  return promise;
}

struct ScanAsyncWork {
  napi_async_work work = nullptr;
  napi_deferred deferred = nullptr;
  std::shared_ptr<DBState> state;
  ScanParams params;
  std::vector<KVItem> items;
  bool ok = true;
  std::string errCode;
  std::string errMsg;
};

void ExecuteScanAsync(napi_env /*env*/, void* data) {
  auto* w = static_cast<ScanAsyncWork*>(data);
  std::shared_lock<std::shared_mutex> lock(w->state->rw_mutex);
  if (w->state->closed || w->state->db == nullptr) {
    w->ok = false;
    w->errCode = "KITDB_CLOSED";
    w->errMsg = "KitDB instance is closed";
    return;
  }
  kitdb::Status s = ExecuteScan(w->state->db, nullptr, w->params, &w->items);
  if (!s.ok()) {
    w->ok = false;
    w->errCode = "KITDB_SCAN_ERROR";
    w->errMsg = s.ToString();
  }
}

void CompleteScanAsync(napi_env env, napi_status /*status*/, void* data) {
  auto* w = static_cast<ScanAsyncWork*>(data);
  if (w->ok) {
    napi_resolve_deferred(env, w->deferred, KVListToJSArray(env, w->items));
  } else {
    napi_reject_deferred(env, w->deferred,
                         CreateError(env, w->errCode.c_str(), w->errMsg));
  }
  napi_delete_async_work(env, w->work);
  delete w;
}

napi_value MethodScanAsync(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value args[2];
  napi_get_cb_info(env, info, &argc, args, nullptr, nullptr);

  if (argc < 1) {
    ThrowError(env, "KITDB_BAD_ARGS", "scanAsync(handle, options?)");
    return nullptr;
  }
  auto state = UnwrapState(env, args[0]);
  if (!state) return nullptr;

  auto* w = new ScanAsyncWork();
  w->state = std::move(state);
  if (argc >= 2) {
    w->params = ParseScanParams(env, args[1]);
  }

  napi_value promise, resourceName;
  napi_create_promise(env, &w->deferred, &promise);
  napi_create_string_utf8(env, "kitdb.scanAsync", NAPI_AUTO_LENGTH,
                          &resourceName);
  napi_create_async_work(env, nullptr, resourceName, ExecuteScanAsync,
                         CompleteScanAsync, w, &w->work);
  napi_queue_async_work(env, w->work);
  return promise;
}

struct CompactAsyncWork {
  napi_async_work work = nullptr;
  napi_deferred deferred = nullptr;
  std::shared_ptr<DBState> state;
  bool hasStart = false, hasEnd = false;
  std::string startStr, endStr;
  bool ok = true;
};

void ExecuteCompactAsync(napi_env /*env*/, void* data) {
  auto* w = static_cast<CompactAsyncWork*>(data);
  std::shared_lock<std::shared_mutex> lock(w->state->rw_mutex);
  if (w->state->closed || w->state->db == nullptr) {
    w->ok = false;
    return;
  }
  kitdb::Slice sSlice(w->startStr), eSlice(w->endStr);
  w->state->db->CompactRange(w->hasStart ? &sSlice : nullptr,
                             w->hasEnd ? &eSlice : nullptr);
}

void CompleteCompactAsync(napi_env env, napi_status /*status*/, void* data) {
  auto* w = static_cast<CompactAsyncWork*>(data);
  if (w->ok) {
    napi_value undef;
    napi_get_undefined(env, &undef);
    napi_resolve_deferred(env, w->deferred, undef);
  } else {
    napi_reject_deferred(
        env, w->deferred,
        CreateError(env, "KITDB_CLOSED", "KitDB instance is closed"));
  }
  napi_delete_async_work(env, w->work);
  delete w;
}

napi_value MethodCompactRangeAsync(napi_env env, napi_callback_info info) {
  size_t argc = 3;
  napi_value args[3];
  napi_get_cb_info(env, info, &argc, args, nullptr, nullptr);

  if (argc < 1) {
    ThrowError(env, "KITDB_BAD_ARGS", "compactRangeAsync(handle, start?, end?)");
    return nullptr;
  }
  auto state = UnwrapState(env, args[0]);
  if (!state) return nullptr;

  auto* w = new CompactAsyncWork();
  w->state = std::move(state);
  w->hasStart = (argc >= 2) && GetStringArg(env, args[1], &w->startStr);
  w->hasEnd = (argc >= 3) && GetStringArg(env, args[2], &w->endStr);

  napi_value promise, resourceName;
  napi_create_promise(env, &w->deferred, &promise);
  napi_create_string_utf8(env, "kitdb.compactRangeAsync", NAPI_AUTO_LENGTH,
                          &resourceName);
  napi_create_async_work(env, nullptr, resourceName, ExecuteCompactAsync,
                         CompleteCompactAsync, w, &w->work);
  napi_queue_async_work(env, w->work);
  return promise;
}

// ---- DB Management ----

napi_value MethodDestroyDB(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value args[1];
  napi_get_cb_info(env, info, &argc, args, nullptr, nullptr);

  std::string path;
  if (argc < 1 || !GetStringArg(env, args[0], &path)) {
    ThrowError(env, "KITDB_BAD_ARGS", "destroyDB(path) requires a string path");
    return nullptr;
  }

  kitdb::Status s = kitdb::DestroyDB(path, kitdb::Options());
  if (!s.ok()) {
    ThrowError(env, "KITDB_DESTROY_ERROR", s.ToString());
    return nullptr;
  }

  napi_value undef;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value MethodRepairDB(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value args[1];
  napi_get_cb_info(env, info, &argc, args, nullptr, nullptr);

  std::string path;
  if (argc < 1 || !GetStringArg(env, args[0], &path)) {
    ThrowError(env, "KITDB_BAD_ARGS", "repairDB(path) requires a string path");
    return nullptr;
  }

  kitdb::Status s = kitdb::RepairDB(path, kitdb::Options());
  if (!s.ok()) {
    ThrowError(env, "KITDB_REPAIR_ERROR", s.ToString());
    return nullptr;
  }

  napi_value undef;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value MethodVersion(napi_env env, napi_callback_info /*info*/) {
  napi_value val;
  const char* ver = "KitDB 2.0.0 (native C++ LSM-tree engine with async N-API & snapshots)";
  napi_create_string_utf8(env, ver, std::strlen(ver), &val);
  return val;
}

napi_value Init(napi_env env, napi_value exports) {
  napi_property_descriptor props[] = {
      {"open", nullptr, MethodOpen, nullptr, nullptr, nullptr, napi_default,
       nullptr},
      {"close", nullptr, MethodClose, nullptr, nullptr, nullptr, napi_default,
       nullptr},
      {"put", nullptr, MethodPut, nullptr, nullptr, nullptr, napi_default,
       nullptr},
      {"get", nullptr, MethodGet, nullptr, nullptr, nullptr, napi_default,
       nullptr},
      {"del", nullptr, MethodDel, nullptr, nullptr, nullptr, napi_default,
       nullptr},
      {"batch", nullptr, MethodBatch, nullptr, nullptr, nullptr, napi_default,
       nullptr},
      {"scan", nullptr, MethodScan, nullptr, nullptr, nullptr, napi_default,
       nullptr},
      {"createSnapshot", nullptr, MethodCreateSnapshot, nullptr, nullptr,
       nullptr, napi_default, nullptr},
      {"releaseSnapshot", nullptr, MethodReleaseSnapshot, nullptr, nullptr,
       nullptr, napi_default, nullptr},
      {"getSnapshot", nullptr, MethodGetSnapshot, nullptr, nullptr, nullptr,
       napi_default, nullptr},
      {"scanSnapshot", nullptr, MethodScanSnapshot, nullptr, nullptr, nullptr,
       napi_default, nullptr},
      {"getProperty", nullptr, MethodGetProperty, nullptr, nullptr, nullptr,
       napi_default, nullptr},
      {"compactRange", nullptr, MethodCompactRange, nullptr, nullptr, nullptr,
       napi_default, nullptr},
      {"verifyIntegrity", nullptr, MethodVerifyIntegrity, nullptr, nullptr,
       nullptr, napi_default, nullptr},
      {"batchAsync", nullptr, MethodBatchAsync, nullptr, nullptr, nullptr,
       napi_default, nullptr},
      {"scanAsync", nullptr, MethodScanAsync, nullptr, nullptr, nullptr,
       napi_default, nullptr},
      {"compactRangeAsync", nullptr, MethodCompactRangeAsync, nullptr, nullptr,
       nullptr, napi_default, nullptr},
      {"destroyDB", nullptr, MethodDestroyDB, nullptr, nullptr, nullptr,
       napi_default, nullptr},
      {"repairDB", nullptr, MethodRepairDB, nullptr, nullptr, nullptr,
       napi_default, nullptr},
      {"version", nullptr, MethodVersion, nullptr, nullptr, nullptr,
       napi_default, nullptr},
  };

  napi_define_properties(env, exports, sizeof(props) / sizeof(props[0]), props);
  return exports;
}

}  // namespace

NAPI_MODULE(NODE_GYP_MODULE_NAME, Init)
