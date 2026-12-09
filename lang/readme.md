# Jitsi Meet Translation

Jitsi Meet uses the [i18next](https://www.i18next.com) library for translation.
i18next uses separate JSON files for each language.

Think of `lang/main.json` as the app's **master script**, and each `lang/main-<lang>.json` file as a **localized translation book** sharing the same keys (for example, `dialog.Ok`). Components look up a key instead of hardcoding UI text—like reading a numbered cue card—so switching languages updates every screen cleanly without changing component markup.


## Translating Jitsi Meet

The translation of Jitsi Meet is handled by editing the language files manually.

You can use the `update-translation.js` script as follows to help you with that:

```sh
cd lang
node update-translation.js main-es.json
```

That will cause the `main-es.json` file to be updated with all the missing keys set as empty
strings. All that's missing is for you to fill in the blanks!

To sort and validate language files before opening a PR (CI runs these checks whenever files under `lang/` change):

```sh
npm run lang-sort
npm run lint:lang
npm run lint:i18n
```

## Development

If you want to add new functionality for Jitsi Meet and you have text that needs to be translated, add the key and English value to `lang/main.json` for each translatable string.
Then use one of the React/i18next helpers to render the translated string for the active language:

* **In React function components** – use the `useTranslation` hook from `react-i18next`:

 ```tsx
 import { useTranslation } from 'react-i18next';

 const { t } = useTranslation();

 return <span>{ t('dialog.Ok') }</span>;
 ```

* **In React class components** – wrap the component with `translate()` from `react/features/base/i18n/functions` (which wraps `withTranslation` from `react-i18next`) and call `this.props.t(...)`:

 ```tsx
 import { WithTranslation } from 'react-i18next';
 import { translate } from '../base/i18n/functions';

 interface IProps extends WithTranslation {
     // component props
 }

 // Inside render():
 // this.props.t('dialog.Ok')
 export default translate(MyComponent);
 ```

* **Outside React components** (for example in Redux actions or middleware) – call `i18next.t(...)` using `react/features/base/i18n/i18next`:

 ```ts
 import i18next from '../base/i18n/i18next';

 i18next.t('dialog.Ok');
 ```

* **Translations containing links or line breaks (web)** – use `TranslationWithMarkup` (`react/features/base/i18n/components/web/TranslationWithMarkup`) with indexed tags (such as `<0>text</0>` or `<0/>`) and `createTranslationLink` / `createTranslationLineBreak` from `react/features/base/i18n/functions`. Think of indexed tags as **numbered fill-in-the-blank slots**: translators can move `<0>...</0>` to fit their language's sentence order while the app code keeps full control over the link's `href` target.

**Note:** Do not translate DOM elements via `data-i18n` attributes or raw HTML strings; `modules/translation/translation.js` intentionally avoids DOM-wide attribute translation to prevent HTML injection.

For interpolation and other translation options, see the [i18next documentation](https://www.i18next.com/translation-function/essentials).
