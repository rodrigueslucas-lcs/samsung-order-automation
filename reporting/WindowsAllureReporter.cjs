const { default: AllureReporter } = require('allure-playwright');

// Allure publishes a temporary attachment by rename. A Windows file lock may
// outlive its close. Only retry this writer operation, never the test.
function retryBusyRename(write, wait = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)) {
  for (let attempt = 0; ; attempt++) {
    try { return write(); }
    catch (error) {
      if (attempt >= 4 || error.code !== 'EBUSY' || error.syscall !== 'rename') throw error;
      wait(50 * 2 ** attempt);
    }
  }
}

class WindowsAllureReporter extends AllureReporter {
  onBegin(suite) {
    super.onBegin(suite);
    const writer = this.allureRuntime.writer;
    const publish = writer.writeAttachmentFromPath.bind(writer);
    writer.writeAttachmentFromPath = (...args) => retryBusyRename(() => publish(...args));
  }
}

module.exports = WindowsAllureReporter;
module.exports.retryBusyRename = retryBusyRename;
