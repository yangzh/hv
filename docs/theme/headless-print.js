// print.html calls window.print() 100ms after load. Under headless Chrome that starts a print job,
// so mdbook-pdf's own Page.printToPDF then fails with "Page is already being printed".
// A reader's browser keeps the dialog: only an automated, headless page loses the auto-print.
if (navigator.webdriver || /HeadlessChrome/.test(navigator.userAgent)) {
    window.print = function () {};
}
