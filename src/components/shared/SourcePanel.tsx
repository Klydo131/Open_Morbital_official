// SPDX-License-Identifier: AGPL-3.0-or-later

// People who use a hosted copy are entitled to its source. If you change the
// code and let others use it, point this at yours.
const SOURCE = 'https://github.com/Klydo131/Open_Morbital_official';

export function SourcePanel() {
  return (
    <div className="sonata-settings-section">
      <div className="sonata-settings-section__title">Source</div>
      <div className="sonata-settings-row">
        <div>
          <a className="sonata-settings-row__label" href={SOURCE} target="_blank" rel="noopener noreferrer">Source code and licences</a>
          <div className="sonata-settings-row__sub">Free software under the AGPL-3.0, with no warranty. NOTICES.md lists what it is built from.</div>
        </div>
      </div>
    </div>
  );
}
