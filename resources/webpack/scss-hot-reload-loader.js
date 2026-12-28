/* global __dirname */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const sass = require('sass');

/**
 * The stylesheet the app links to (see index.html) and which "make deploy-css" builds for production.
 */
const OUTPUT_FILE = path.resolve(__dirname, '../../css/all.css');

/**
 * The SCSS files used by the last successful compilation. They are kept so that a syntax error in one of them does
 * not stop webpack from watching the others.
 */
let lastIncludedFiles = [];

/**
 * The version of the last successful compilation.
 */
let lastVersion = '';

/**
 * Builds the code that runs in the browser. On a hot update it replaces the link to css/all.css with a new one
 * whose query string changes, so the browser fetches the rebuilt stylesheet. The new link is added before the old
 * one is removed, so the page is never left unstyled. Relative URLs in the stylesheet still resolve against css/,
 * as they do in production.
 *
 * @param {string} version - A hash of the compiled CSS.
 * @returns {string} The module source.
 */
function getClientSource(version) {
    return `
module.exports = ${JSON.stringify(version)};

if (module.hot) {
    module.hot.accept();
    module.hot.dispose(data => {
        data.reloaded = true;
    });

    if (module.hot.data && module.hot.data.reloaded) {
        document.querySelectorAll('link[rel="stylesheet"]').forEach(link => {
            const href = link.getAttribute('href') || '';

            if (!/(^|\\/)css\\/all\\.css(\\?|$)/.test(href)) {
                return;
            }

            const next = link.cloneNode();

            next.setAttribute('href', href.split('?')[0] + '?v=' + module.exports);
            next.onload = next.onerror = () => link.remove();
            link.after(next);
        });
    }
}
`;
}

/**
 * Webpack loader, used only by the development server, that compiles css/main.scss into css/all.css. Every SCSS
 * file the compilation reads becomes a webpack dependency, so editing any of them rebuilds the stylesheet and sends
 * a hot update to the browser instead of requiring a restart of "make dev".
 *
 * @returns {string} The module source.
 */
module.exports = function scssHotReloadLoader() {
    let result;

    try {
        result = sass.renderSync({ file: this.resourcePath });
    } catch (error) {
        // Report the error (the dev server shows it in the overlay) but keep the module valid and the stylesheet
        // as it was. A module that throws would make the next update reload the whole page.
        lastIncludedFiles.forEach(file => this.addDependency(file));
        error.file && this.addDependency(path.resolve(error.file));
        this.emitError(error);

        return getClientSource(lastVersion);
    }

    lastIncludedFiles = result.stats.includedFiles.map(file => path.resolve(file));
    lastIncludedFiles.forEach(file => this.addDependency(file));

    fs.writeFileSync(OUTPUT_FILE, result.css);

    lastVersion = crypto.createHash('sha1').update(result.css)
        .digest('hex')
        .slice(0, 8);

    return getClientSource(lastVersion);
};
