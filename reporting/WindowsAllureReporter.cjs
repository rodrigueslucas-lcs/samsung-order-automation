const { default: AllureReporter } = require('allure-playwright');

// Allure publishes attachments and result JSON by rename. A Windows lock may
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

function protectWriter(writer) {
  for (const method of ['writeAttachmentFromPath', 'writeAttachment', 'writeResult', 'writeGroup']) {
    const publish = writer[method].bind(writer);
    writer[method] = (...args) => retryBusyRename(() => publish(...args));
  }
}

class WindowsAllureReporter extends AllureReporter {
  onBegin(suite) {
    super.onBegin(suite);
    protectWriter(this.allureRuntime.writer);
  }
}

module.exports = WindowsAllureReporter;
module.exports.retryBusyRename = retryBusyRename;
module.exports.protectWriter = protectWriter;
