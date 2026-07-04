// ============================================================================
// Vendored from npm package "cubejs" v1.3.2 (MIT License, see ./LICENSE)
// Source: https://unpkg.com/cubejs@1.3.2/lib/async.js
//
// 왜 필요한가: cube.solve()는 동기(synchronous) 함수라서 계산하는 동안
//   브라우저 화면이 완전히 멈춘다. 특히 사용자가 색을 잘못 입력해서
//   "실제로는 존재할 수 없는" 큐브 상태를 넣으면, solve()가 답을 못 찾고
//   오랫동안(수십 초 이상) 헤매면서 탭이 응답 없음 상태가 되는 문제가 있었다.
//   이 파일은 실제 탐색을 Web Worker(별도 스레드)에서 돌려서 메인 화면이
//   멈추지 않게 해준다 (Cube.asyncInit / cube.asyncSolve 제공).
// ============================================================================
(function() {
  var Cube, Extend, Include, key, value;

  Cube = this.Cube || require('./cube');

  Extend = {
    asyncOK: !!window.Worker,
    _asyncSetup: function(workerURI) {
      if (this._worker) {
        return;
      }
      this._worker = new window.Worker(workerURI);
      this._worker.addEventListener('message', (e) => {
        return this._asyncEvent(e);
      });
      return this._asyncCallbacks = {};
    },
    _asyncEvent: function(e) {
      var callback, callbacks;
      callbacks = this._asyncCallbacks[e.data.cmd];
      if (!(callbacks && callbacks.length)) {
        return;
      }
      callback = callbacks[0];
      callbacks.splice(0, 1);
      return callback(e.data);
    },
    _asyncCallback: function(cmd, callback) {
      var base;
      (base = this._asyncCallbacks)[cmd] || (base[cmd] = []);
      return this._asyncCallbacks[cmd].push(callback);
    },
    asyncInit: function(workerURI, callback) {
      this._asyncSetup(workerURI);
      this._asyncCallback('init', function() {
        return callback();
      });
      return this._worker.postMessage({
        cmd: 'init'
      });
    },
    _asyncSolve: function(cube, callback) {
      this._asyncSetup();
      this._asyncCallback('solve', function(data) {
        return callback(data.algorithm);
      });
      return this._worker.postMessage({
        cmd: 'solve',
        cube: cube.toJSON()
      });
    },
    asyncScramble: function(callback) {
      this._asyncSetup();
      this._asyncCallback('solve', function(data) {
        return callback(Cube.inverse(data.algorithm));
      });
      return this._worker.postMessage({
        cmd: 'solve',
        cube: Cube.random().toJSON()
      });
    }
  };

  Include = {
    asyncSolve: function(callback) {
      return Cube._asyncSolve(this, callback);
    }
  };

  for (key in Extend) {
    value = Extend[key];
    Cube[key] = value;
  }

  for (key in Include) {
    value = Include[key];
    Cube.prototype[key] = value;
  }

}).call(this);
