# Third-party parts

This package carries these mods and fonts from other people, each under its own licence
(the licence file sits in the mod's or font's folder).

| Part | From | Licence | Changes here |
|---|---|---|---|
| `mods/md-review` | [h0ru5/herdr-md-review](https://github.com/h0ru5/herdr-md-review) (a remix of jlopezlira's [herdr-kanso](https://github.com/jlopezlira/herdr-kanso) Markdown panel) | Apache-2.0 | none |
| `mods/over9k-prompts` | herunan's [herdr-over9k](https://github.com/herunan/herdr-over9k), `over9k-timeline` | MIT | `mod.json` `place` is `"none"` (upstream: `"right"`), so installing it doesn't dock it into your layout; the TIMELINE key opens it |
| `mods/usage-limits` | [nozikov/herdr-usage-limits](https://github.com/nozikov/herdr-usage-limits) | MIT | none |
| `mods/skillsgate` | [skillsgate/skillsgate](https://github.com/skillsgate/skillsgate), `herdr/skillsgate` | MIT | none |
| Michroma font (`mods/offworld-frame/fonts`) | The Michroma Project Authors | SIL OFL 1.1 | none |
| Share Tech Mono font (`mods/offworld-frame/fonts`) | Carrois Type Design, Ralph du Carrois | SIL OFL 1.1 | none |
| VT323 font (`mods/offworld-frame/fonts`) | The VT323 Project Authors | SIL OFL 1.1 | none |

Versions taken on 2026-12-10: herdr-md-review `1609a35`, herdr-over9k `2fde4a4`,
herdr-usage-limits `862bff4`, skillsgate `7c0ff92`.

Everything else (`claude-restart`, `focus-dim`, `questions`, `fullscreen`, `link-router`, `offworld-agents`, `offworld-alert`, `offworld-boot`, `offworld-frame`, `offworld-header`, `offworld-pane`, `offworld-spaces`, `offworld-status`, `space-swap`, `timeline-toggle`, the layout and the theme)
is this package's own, under the MIT licence in [LICENSE](LICENSE).
