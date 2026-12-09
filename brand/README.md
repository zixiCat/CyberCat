# CyberFish branding

CyberFish uses the blue-haired Big Fish community character as its app icon,
avatar and animated companion. The interface keeps its neutral gray palette,
rounded controls and independent selected and hover backgrounds.

| Asset | Use |
| --- | --- |
| CyberFish.png | Original transparent 192 x 192 notification portrait, unchanged |
| CyberFishIcon.png | Chibi portrait icon source with a navy necktie and white collar, generated from the character reference |
| CyberFish.ico | Windows/browser icon at 16, 24, 32, 48, 64, 128 and 256 px |
| NOTICE.md | Artwork attribution and license, also packaged with web assets |

The portrait is copied byte-for-byte from
[poster.png](../apps/web/src/assets/pets/bigfish/poster.png). The separate icon is a
soft chibi portrait with a playful wink, bright blue eye, fluffy periwinkle hair,
fish clip, small maid headband, navy necktie and white collar. It was created with
the built-in imagegen tool using the original portrait as a character reference,
then edited to add the necktie and collar; see
[the generation prompt](icon-prompt.txt). The detailed avatar and 115 animation
clips remain unchanged.
Run ./brand/export-assets.ps1 from the repository root to regenerate both.

The original portrait comes from dsh-pet/assets/pic/notify-done.png in
[PC2005-cloud/dsh-pet](https://github.com/PC2005-cloud/dsh-pet), revision
4348e07aaf320bbe998d08dd99735b7075ee6727. Complete media provenance is in
[provenance.json](../apps/web/src/assets/pets/bigfish/provenance.json).

This is community fan art, not an official DeepSeek character. Artwork is
**CC BY-NC-SA 4.0**, separately from the software's MIT license. See
[the attribution notice](NOTICE.md) for creators and terms.

Webpack copies the portrait and notice into assets/brand/ and the icon into
the web root. Electron and the Windows installer use the same icon. The
installer's legacy internal application ID and existing CyberCat profile path
are retained for safe upgrades; fresh profiles use CyberFish.
