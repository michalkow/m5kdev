import { readFileSync } from "node:fs";
import path from "node:path";
import { createInstance } from "i18next";
import { renderToStaticMarkup } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import { SupportHandlingStatus } from "../components/SupportHandlingStatus";

it.each(["en", "pl"])("explains human handling after AI disappears (%s)", async (locale) => {
  const resources = JSON.parse(
    readFileSync(path.join(__dirname, `../../../../translations/${locale}/web-ui.json`), "utf8")
  );
  const i18n = createInstance();
  await i18n.init({ lng: locale, resources: { [locale]: { "web-ui": resources } } });
  const html = renderToStaticMarkup(
    <I18nextProvider i18n={i18n}>
      <SupportHandlingStatus handling="human" requestHuman={() => {}} />
    </I18nextProvider>
  );
  expect(html).toContain('role="status"');
  expect(html).toContain(resources.support.humanHandoff);
  expect(html).not.toContain("<button");
  const active = renderToStaticMarkup(
    <I18nextProvider i18n={i18n}>
      <SupportHandlingStatus handling="ai" requestHuman={() => {}} />
    </I18nextProvider>
  );
  expect(active).toContain(resources.support.author.ai);
  expect(active).toContain(resources.support.talkToPerson);
  expect(active).not.toContain(resources.support.humanHandoff);
});
