/*
 * anostore.js, the anoStore's own script.
 *
 * The wallet's server program sends this file for the path anostore.js of
 * every tool of the anoStore, whatever file of that name the tool's folder
 * holds (createStoreApp in server/app.js). It gives a tool's page the object
 * anoStore, through which the tool reads and writes its data store, which is
 * everything that the added tool has saved:
 *
 *   anoStore.get(name)                   the value of one record, or null
 *   anoStore.set(name, value, options)   writes one record whole
 *   anoStore.remove(name, options)       deletes one record
 *   anoStore.removeMany(names, options)  deletes several records, all of them or none
 *   anoStore.getMany(names)              an object: each name with its value, or null
 *   anoStore.setMany(records, options)   writes several records, all of them or none
 *   anoStore.list(prefix)                the names of the records that begin with prefix
 *   anoStore.find(query)                 the records that fit, each as { name, value }
 *   anoStore.count(query)                how many records fit
 *   anoStore.onChange(fn)                fn(names) when somebody else wrote or deleted records
 *   anoStore.me()                        this member's username
 *   anoStore.people()                    the usernames of everybody in the tool, the owner's first
 *   anoStore.load()                      every record as one object, or null
 *   anoStore.save(data)                  writes what changed in that object
 *   anoStore.file(path)                  a file of the tool's folder as a Blob
 *
 * Every function but onChange returns a Promise. A rejected Promise carries
 * an Error whose code is 'full', 'too-large', 'changed', 'gone', 'too-many',
 * 'wrong' or 'no-answer'.
 *
 * A tool's page stands in an iframe of the wallet's page. Its origin is the
 * tool's own, the tool's host name under the anoStore's domain name, and
 * never the wallet's, so it reaches nothing of the wallet. This script and
 * the wallet's page talk in messages (postMessage) alone, and no message
 * carries a key or the added tool's id. To the wallet's page go
 * { anoStore: <what>, id, ... } for a call, and { anoStore: 'hello' } when a
 * page of the tool begins. From it come { anoStoreAnswer: true, id, ... },
 * the answer to the call `id`, and { anoStoreChange: true, names }, the
 * names of the records that somebody else in the tool wrote or deleted. The
 * wallet's side of it is src/app/anostore-frame.ts: it counts the calls,
 * sends each call for records to the masterpod as one signed request, and
 * posts the answer back.
 *
 * file() sends no message: it fetches the file of the tool's folder in the
 * tool's own page. The browser keeps a tool's files, and asks at each
 * opening whether a file has changed, whether a tool loads a file by its
 * path or with file().
 *
 * The script works in the tool's own page, the one that the wallet's page
 * shows in its iframe. A page that is opened by itself, or inside an iframe
 * that a tool's page made, has no data store: every function is then
 * rejected at once with the code 'no-answer'.
 *
 * The code below is the code of the stand-in of the same name, with which a
 * maker tries a tool on their own computer (forclaude/anostore-specs.md):
 * both offer the same functions and send the same messages.
 */
(function () {
  'use strict';

  var RECORD_BYTES = 1000000;
  var REQUEST_BYTES = 10000000;
  var NAME_LENGTH = 200;
  var NAMES_AT_ONCE = 1000;
  var WAIT_MS = 120000;
  var PATH_LENGTH = 200;

  // True in the tool's own page: the page that the wallet's page, or the try page, shows in its iframe.
  var framed = window.parent !== window && window.parent === window.top;
  var waiting = {};
  // Each page of a tool numbers its calls from a number of its own. An answer to a call of the page that stood in
  // the iframe before can arrive late, in this page: it then names no call of this page.
  var nextId = Math.floor(Math.random() * 4503599627370496) + 1;
  // The change number of each record that this page has read or written, 0 for one that is not there.
  var seen = Object.create(null);
  // What load() and save() last saw: each top-level property with its JSON text. null before the first of them.
  var kept = null;
  // load() and save() run one after the other.
  var last = Promise.resolve();
  var listener = null;
  // Names that changed before a function was given to onChange.
  var unheard = [];

  function failure(code, text, names) {
    var error = new Error('anoStore: ' + text);
    error.code = code;
    if (names) error.names = names;
    return error;
  }

  function refuse(code, text) {
    return Promise.reject(failure(code, text));
  }

  function bytesOf(text) {
    return new TextEncoder().encode(text).length;
  }

  /** True for a text that the data store cannot hold: one with the character U+0000 or with half of a surrogate pair. */
  function unfit(text) {
    return text.indexOf('\u0000') !== -1 || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:[^\uD800-\uDBFF]|^)[\uDC00-\uDFFF]/.test(text);
  }

  /** What is wrong with a record's name, or null. */
  function nameFault(name) {
    if (typeof name !== 'string') return 'a record\'s name is a text';
    if (name.length < 1 || name.length > NAME_LENGTH) return 'a record\'s name has 1 to ' + NAME_LENGTH + ' characters';
    if (/[\u0000-\u001f\u007f]/.test(name) || unfit(name)) return 'a record\'s name holds no control character and no half of a surrogate pair';
    return null;
  }

  /** The JSON text of a value as { text }, or a sentence on why the data store cannot hold it. */
  function said(value) {
    var odd = false;
    var text;
    try {
      text = JSON.stringify(value, function (key, inner) {
        if (unfit(key) || (typeof inner === 'string' && unfit(inner))) odd = true;
        return inner;
      });
    } catch (error) {
      return 'JSON cannot say this value';
    }
    if (typeof text !== 'string') return 'JSON cannot say this value';
    if (odd) return 'a text holds the character U+0000 or half of a surrogate pair';
    return { text: text };
  }

  /** Sends one call to the page around this one and waits for its answer, WAIT_MS at the most. */
  function ask(what, fields) {
    if (!framed) return refuse('no-answer', 'anoStore does not work in this page: it is open by itself, or inside an iframe that the tool made. Open the tool in the wallet.');
    return new Promise(function (resolve, reject) {
      var id = nextId++;
      var message = { anoStore: what, id: id };
      Object.keys(fields || {}).forEach(function (key) {
        message[key] = fields[key];
      });
      try {
        window.parent.postMessage(message, '*');
      } catch (error) {
        reject(failure('wrong', 'an argument of the call cannot be sent: it is not JSON'));
        return;
      }
      var timer = setTimeout(function () {
        delete waiting[id];
        reject(failure('no-answer', 'no answer'));
      }, WAIT_MS);
      waiting[id] = { resolve: resolve, reject: reject, timer: timer };
    });
  }

  /** Runs the tool's function with the names of records that somebody else wrote or deleted, at most NAMES_AT_ONCE in one call. */
  function heard(names) {
    if (!listener) {
      names.forEach(function (name) {
        if (unheard.indexOf(name) === -1) unheard.push(name);
      });
      return;
    }
    for (var i = 0; i < names.length && listener; i += NAMES_AT_ONCE) listener(names.slice(i, i + NAMES_AT_ONCE));
  }

  window.addEventListener('message', function (event) {
    var answer = event.data;
    if (event.source !== window.parent || !answer || typeof answer !== 'object') return;
    if (answer.anoStoreChange === true && Array.isArray(answer.names)) {
      heard(answer.names);
      return;
    }
    if (answer.anoStoreAnswer !== true) return;
    var asked = waiting[answer.id];
    if (!asked) return;
    delete waiting[answer.id];
    clearTimeout(asked.timer);
    if (answer.error) asked.reject(failure(answer.code || 'no-answer', answer.error, answer.names));
    else asked.resolve(answer);
  });

  // --- reading -------------------------------------------------------------

  function getMany(names) {
    if (!Array.isArray(names) || names.length > NAMES_AT_ONCE) return refuse('wrong', 'getMany() takes a list of at most ' + NAMES_AT_ONCE + ' names');
    for (var i = 0; i < names.length; i += 1) {
      var fault = nameFault(names[i]);
      if (fault) return refuse('wrong', fault);
    }
    return ask('get', { names: names }).then(function (answer) {
      var found = Object.create(null);
      answer.records.forEach(function (record) {
        found[record[0]] = record;
      });
      var out = {};
      names.forEach(function (name) {
        var record = found[name];
        seen[name] = record ? record[2] : 0;
        Object.defineProperty(out, name, { value: record ? record[1] : null, enumerable: true, writable: true, configurable: true });
      });
      return out;
    });
  }

  function get(name) {
    var fault = nameFault(name);
    if (fault) return refuse('wrong', fault);
    return getMany([name]).then(function (out) {
      return out[name];
    });
  }

  function list(prefix) {
    if (prefix === undefined) prefix = '';
    if (typeof prefix !== 'string' || prefix.length > NAME_LENGTH) return refuse('wrong', 'list() takes the beginning of a name, a text of at most ' + NAME_LENGTH + ' characters');
    return ask('list', { prefix: prefix }).then(function (answer) {
      return answer.names;
    });
  }

  /** What is wrong with a query at first sight, or null. The rest is checked where the search runs. */
  function queryFault(query) {
    if (query === null || typeof query !== 'object' || Array.isArray(query)) return 'the query is an object';
    if (query.where !== undefined && (!Array.isArray(query.where) || !query.where.every(function (comparison) {
      return Array.isArray(comparison) && comparison.length === 3 && comparison[2] !== undefined;
    }))) return 'where is a list of comparisons, each a field, a sign and a value, such as ["minutes", "<=", 30]';
    return null;
  }

  function find(query) {
    if (query === undefined) query = {};
    var fault = queryFault(query);
    if (fault) return refuse('wrong', fault);
    return ask('find', { query: query }).then(function (answer) {
      return answer.records.map(function (record) {
        seen[record[0]] = record[2];
        return { name: record[0], value: record[1] };
      });
    });
  }

  function count(query) {
    if (query === undefined) query = {};
    var fault = queryFault(query);
    if (fault) return refuse('wrong', fault);
    return ask('count', { query: query }).then(function (answer) {
      return answer.count;
    });
  }

  // --- writing -------------------------------------------------------------

  /** Sends one write: `set` is a list of [name, value], `remove` a list of names. All of it is written, or nothing. */
  function write(set, remove, options) {
    var fields = { set: set, remove: remove };
    if (options && options.ifUnchanged === true) {
      fields.expect = set.map(function (pair) {
        return [pair[0], seen[pair[0]] || 0];
      }).concat(remove.map(function (name) {
        return [name, seen[name] || 0];
      }));
    }
    return ask('write', fields).then(function (answer) {
      answer.changes.forEach(function (pair) {
        seen[pair[0]] = pair[1];
      });
    });
  }

  function setMany(records, options) {
    if (records === null || typeof records !== 'object' || Array.isArray(records)) return refuse('wrong', 'setMany() takes an object: each name with its value');
    var names = Object.keys(records);
    var set = [];
    var bytes = 0;
    for (var i = 0; i < names.length; i += 1) {
      var fault = nameFault(names[i]);
      if (fault) return refuse('wrong', fault);
      var value = said(records[names[i]]);
      if (typeof value === 'string') return refuse('wrong', value);
      var size = bytesOf(value.text);
      if (size > RECORD_BYTES) return refuse('too-large', 'the record ' + names[i] + ' holds more than ' + RECORD_BYTES + ' bytes as JSON');
      bytes += bytesOf(names[i]) + size;
      set.push([names[i], JSON.parse(value.text)]);
    }
    if (bytes > REQUEST_BYTES) return refuse('too-large', 'one request carries at most ' + REQUEST_BYTES + ' bytes of records');
    if (set.length === 0) return Promise.resolve();
    return write(set, [], options);
  }

  function set(name, value, options) {
    if (typeof name !== 'string') return refuse('wrong', 'a record\'s name is a text');
    var records = {};
    Object.defineProperty(records, name, { value: value, enumerable: true });
    return setMany(records, options);
  }

  function remove(name, options) {
    var fault = nameFault(name);
    if (fault) return refuse('wrong', fault);
    return write([], [name], options);
  }

  function removeMany(names, options) {
    if (!Array.isArray(names) || names.length > NAMES_AT_ONCE) return refuse('wrong', 'removeMany() takes a list of at most ' + NAMES_AT_ONCE + ' names');
    var remove = [];
    for (var i = 0; i < names.length; i += 1) {
      var fault = nameFault(names[i]);
      if (fault) return refuse('wrong', fault);
      if (remove.indexOf(names[i]) === -1) remove.push(names[i]);
    }
    if (remove.length === 0) return Promise.resolve();
    return write([], remove, options);
  }

  // --- one object ----------------------------------------------------------

  /**
   * Reads every record, in as many requests as the records need, and
   * remembers each as load() and save() need it. Gives the object, or null
   * when there is no record.
   */
  function readAll() {
    var data = {};
    var texts = Object.create(null);
    var some = false;
    function more(after) {
      return ask('load', after === undefined ? {} : { after: after }).then(function (answer) {
        answer.records.forEach(function (record) {
          seen[record[0]] = record[2];
          texts[record[0]] = JSON.stringify(record[1]);
          Object.defineProperty(data, record[0], { value: record[1], enumerable: true, writable: true, configurable: true });
          some = true;
        });
        if (answer.next !== undefined) return more(answer.next);
        kept = texts;
        return some ? data : null;
      });
    }
    return more();
  }

  function load() {
    var done = last.then(readAll);
    last = done.catch(function () {});
    return done;
  }

  function save(data) {
    var value = said(data);
    if (typeof value === 'string' || value.text.charAt(0) !== '{') return refuse('wrong', 'save() takes one object that JSON can say');
    var clean = JSON.parse(value.text);
    var names = Object.keys(clean);
    for (var i = 0; i < names.length; i += 1) {
      var fault = nameFault(names[i]);
      if (fault) return refuse('wrong', 'the top-level property ' + JSON.stringify(names[i]) + ': ' + fault);
    }
    var done = last.then(function () {
      // In a page that has neither loaded nor saved yet, every property is written and nothing is deleted.
      if (kept === null) kept = Object.create(null);
      var texts = Object.create(null);
      var set = [];
      var gone = [];
      var bytes = 0;
      names.forEach(function (name) {
        var text = JSON.stringify(clean[name]);
        texts[name] = text;
        if (kept[name] === text) return;
        var size = bytesOf(text);
        if (size > RECORD_BYTES) throw failure('too-large', 'the top-level property ' + name + ' holds more than ' + RECORD_BYTES + ' bytes as JSON');
        bytes += bytesOf(name) + size;
        set.push([name, clean[name]]);
      });
      Object.keys(kept).forEach(function (name) {
        if (texts[name] === undefined) gone.push(name);
      });
      if (bytes > REQUEST_BYTES) throw failure('too-large', 'one request carries at most ' + REQUEST_BYTES + ' bytes of records');
      if (set.length === 0 && gone.length === 0) return undefined;
      return write(set, gone).then(function () {
        set.forEach(function (pair) {
          kept[pair[0]] = texts[pair[0]];
        });
        gone.forEach(function (name) {
          delete kept[name];
        });
      });
    });
    last = done.catch(function () {});
    return done;
  }

  // --- other people --------------------------------------------------------

  function onChange(fn) {
    if (fn !== null && typeof fn !== 'function') throw failure('wrong', 'onChange() takes a function, or null');
    listener = fn;
    if (!listener || unheard.length === 0) return;
    var names = unheard;
    unheard = [];
    Promise.resolve().then(function () {
      heard(names);
    });
  }

  function me() {
    return ask('me', {}).then(function (answer) {
      return answer.me;
    });
  }

  function people() {
    return ask('people', {}).then(function (answer) {
      return answer.people;
    });
  }

  // --- the tool's own files --------------------------------------------------

  /**
   * A file of the tool's own folder, as a Blob. `path` is the file's path
   * from the folder's top, such as 'img/world.png'. The file is fetched in
   * this page, under the tool's own host name, where the folder's top is
   * the top of the address. The browser keeps the file as it keeps every
   * file that the tool's page loads, and asks at each opening whether it
   * has changed. A folder that has no such file is the code 'wrong': the
   * tool's code names a file that is not there. A file that did not arrive
   * is 'no-answer'. The Blob has the type that the file was sent with. The
   * call has no time limit: a large file takes as long as the connection
   * needs.
   */
  function file(path) {
    if (typeof path !== 'string' || path.length < 1 || path.length > PATH_LENGTH || !/^(?:[a-z0-9][a-z0-9._-]*\/)*[a-z0-9][a-z0-9._-]*$/.test(path)) {
      return refuse('wrong', 'file() takes the path of a file of the tool\'s folder from the folder\'s top, such as "img/world.png"');
    }
    if (!framed) return refuse('no-answer', 'anoStore does not work in this page: it is open by itself, or inside an iframe that the tool made. Open the tool in the wallet.');
    return fetch('/' + path).then(function (res) {
      if (res.status === 404) throw failure('wrong', 'the folder has no file ' + path);
      if (!res.ok) throw failure('no-answer', 'the file did not arrive');
      var type = res.headers.get('content-type') || 'application/octet-stream';
      return res.blob().then(function (blob) {
        return blob.slice(0, blob.size, type);
      });
    }).catch(function (error) {
      // A fetch that was rejected, and a file that broke off on its way, carry no code of the anoStore's.
      throw error && error.code ? error : failure('no-answer', 'the file did not arrive');
    });
  }

  window.anoStore = {
    get: get, set: set, remove: remove, removeMany: removeMany, getMany: getMany, setMany: setMany,
    list: list, find: find, count: count, onChange: onChange, me: me, people: people,
    load: load, save: save, file: file,
  };

  // Tells the page around this one that a page of the tool has begun, so that changes are counted from here on.
  if (framed) window.parent.postMessage({ anoStore: 'hello' }, '*');
  else console.warn('anostore.js: this page is open by itself, or inside an iframe that the tool made, so anoStore does not work in it. Open the tool in the wallet.');
})();
