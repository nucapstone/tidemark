# Credits for the Site

## SWOT Level 3 at AVISO

The product is produced by AVISO/DUACS and licensed by CNES under the AVISO License, and nothing here implies that CNES or AVISO endorses Tidemark.

AVISO/DUACS 2024. "SWOT Level-3 SSH Unsmoothed." Version 3. *CNES*. <https://doi.org/10.24400/527896/A01-2024.003>.

"The SWOT L3_LR_SSH product, derived from the L2 SWOT KaRIn low rate ocean data products (NASA/JPL and CNES), is produced and made freely available by AVISO and DUACS teams as part of the DESMOS Science Team project." CNES licenses the product under the AVISO License, <https://www.aviso.altimetry.fr/fileadmin/documents/data/License_Aviso.pdf>, and Tidemark modified it, keeping only the lines and the pixels of each pass within reach of a gauge and the variables its tables read.

The terms at <https://www.aviso.altimetry.fr/fileadmin/documents/data/License_Aviso.pdf> read, in part:

> You must not Share the Licensed Material, in its original, unmodified form, through any operational platform intended for onward mass distribution — including but not limited to a web portal, public API, or cloud data infrastructure — without prior written authorization from CNES.

## U.S. Census Bureau's cartographic boundary files

The U.S. Census Bureau publishes the states' boundaries, simplified for display at 1:500,000 and clipped to the shoreline.

U.S. Census Bureau 2024. "2024 Cartographic Boundary File (SHP), State and Equivalent Entities for United States, 1:500,000." <https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_state_500k.zip>.

The terms are at <https://www.usa.gov/government-copyright>.

## NOAA CO-OPS

The data are NOAA's, produced by the National Ocean Service's Center for Operational Oceanographic Products and Services (CO-OPS).

NOAA CO-OPS 2026. "CO-OPS Data Retrieval API and Metadata API." <https://tidesandcurrents.noaa.gov/web_services_info.html>.

The terms at <https://tidesandcurrents.noaa.gov/disclaimers.html> read, in part:

> NOS requests that attribution be given whenever NOS material is reproduced and re-disseminated.

> These raw data have not been subjected to the National Ocean Service's quality control or quality assurance procedures and do not meet the criteria and standards of official National Ocean Service data. They are released for limited public use as preliminary data to be used only with appropriate caution.

## NERACOOS ERDDAP

Each dataset names the Gulf of Maine Research Institute (GMRI) or Brown University as its institution and declares the license quoted below on its own page, as the Bath gauge's dataset does, and NERACOOS serves them through its ERDDAP.

Gulf of Maine Research Institute & Brown University 2026. "NERACOOS ERDDAP." *Northeastern Regional Association of Coastal Ocean Observing Systems*. <https://data.neracoos.org/erddap/>.

These research findings were informed in part by data provided by the Northeastern Regional Association of Coastal Ocean Observing Systems (NERACOOS) and accessed through NERACOOS's ERDDAP. NERACOOS is a component of the U.S. Integrated Ocean Observing System.

The terms at <https://data.neracoos.org/erddap/info/Hohonu_tide_Bath_ME/index.html> read, in part:

> The data may be used and redistributed for free but is not intended for legal use, since it may contain inaccuracies. Neither the data Contributor, ERD, NOAA, nor the United States Government, nor any of their employees or contractors, makes any warranty, express or implied, including warranties of merchantability and fitness for a particular purpose, or assumes any legal liability for the accuracy, completeness, or usefulness, of this information.

## Hohonu dashboard

Hohonu's dashboard names whether each gauge measures by ultrasound or by radar, and gives each gauge's flood thresholds.

Hohonu 2026. "Hohonu Dashboard." <https://dashboard.hohonu.io/>.

## Natural Earth

Natural Earth publishes the land, the minor islands, and the lakes the site's cards draw beyond the Gulf of Maine.

Natural Earth 2022. "Natural Earth 1:10m Physical Vectors: Land, Minor Islands, and Lakes." Version 5.1.1. <https://www.naturalearthdata.com/downloads/10m-physical-vectors/>.

Made with Natural Earth. Free vector and raster map data @ naturalearthdata.com. In the public domain.

The terms at <https://www.naturalearthdata.com/about/terms-of-use/> read, in part:

> All versions of Natural Earth raster + vector map data found on this website are in the public domain.

## NOAA's ETOPO1

NOAA's National Geophysical Data Center produced the model, which its National Centers for Environmental Information publish.

NOAA National Geophysical Data Center 2009. "ETOPO1 1 Arc-Minute Global Relief Model." *NOAA National Centers for Environmental Information*. <https://doi.org/10.7289/V5C8276M>.

Amante, C. and B.W. Eakins, 2009. ETOPO1 1 Arc-Minute Global Relief Model: Procedures, Data Sources and Analysis. NOAA Technical Memorandum NESDIS NGDC-24. National Geophysical Data Center, NOAA. doi:10.7289/V5C8276M.

The terms are at <https://www.usa.gov/government-copyright>.

## NGS Data Explorer

NOAA's National Geodetic Survey serves each survey mark's datasheet through its Data Explorer API.

National Geodetic Survey 2026. "NGS Data Explorer API." <https://geodesy.noaa.gov/web_services/data-explorer.shtml>.

The terms are at <https://www.usa.gov/government-copyright>.

## VDatum

NOAA's National Ocean Service publishes VDatum, whose web service gives each conversion beside its uncertainty.

NOAA National Ocean Service 2026. "VDatum." <https://vdatum.noaa.gov/>.

The conversions between vertical datums obtained through the use of original VDatum originate with NOAA/NOS.

The terms are at <https://www.usa.gov/government-copyright>.

## OpenStreetMap coastline

The coastline is derived by osmdata.openstreetmap.de, through osmcoastline, from the ways OpenStreetMap's contributors tag `natural=coastline`.

OpenStreetMap contributors 2026. "Coastlines." *osmdata.openstreetmap.de*. <https://osmdata.openstreetmap.de/data/coastlines.html>.

© OpenStreetMap contributors, available under the Open Database License (ODbL), <https://opendatacommons.org/licenses/odbl/1-0/>. The cut of the coastline each release carries and the distance to the coast each sample of the example pass holds, which the package and the site ship, are derived from it, so Tidemark offers them under the same license, as its share-alike terms set out, and a table a run derives from the coastline takes the same terms wherever it is shared, the samples table for its coastline_distance column and the coasts table whole, every value of which is computed from those distances. `mise run data:fetch:coast` makes the cut.

The terms at <https://www.openstreetmap.org/copyright> read, in part:

> OpenStreetMap is open data, licensed under the Open Data Commons Open Database License (ODbL) by the OpenStreetMap Foundation (OSMF).

> You are free to copy, distribute, transmit and adapt our data, as long as you credit OpenStreetMap and its contributors. If you alter or build upon our data, you may distribute the result only under the same license.

## GMRT

The Global Multi-Resolution Topography Synthesis is hosted at the Lamont-Doherty Earth Observatory of Columbia University.

Ryan et al. 2009. "Global Multi-Resolution Topography Synthesis." <https://doi.org/10.1029/2008GC002332>.

Depths and heights from the Global Multi-Resolution Topography Synthesis (GMRT), <https://www.gmrt.org/>, described by Ryan et al. in Geochemistry, Geophysics, Geosystems 10(3), Q03014, and licensed under CC BY 4.0, <https://creativecommons.org/licenses/by/4.0/>. Tidemark modified them, tracing closed steps of depth and height from the grid as lines.

The terms at <https://www.gmrt.org/about/terms_of_use.php> read, in part:

> Appropriate acknowledgment with a byline/credit/link must be given to the Global Multi-Resolution Topography Synthesis (GMRT).

## Statistics Canada's cartographic boundary file

Statistics Canada publishes the provinces' boundaries as of the census's geographic reference date.

Statistics Canada 2021. "Provinces/Territories, Cartographic Boundary File, 2021 Census." <https://www12.statcan.gc.ca/census-recensement/2021/geo/sip-pis/boundary-limites/files-fichiers/lpr_000b21a_e.zip>.

Adapted from Statistics Canada, Provinces/Territories, Cartographic Boundary File, 2021 Census, January 1, 2021. This does not constitute an endorsement by Statistics Canada of this product.

The terms at <https://www.statcan.gc.ca/en/reference/licence> read, in part:

> Where any Information is contained within a Value-added Product, you shall include on such Value-added Product the following notice: Adapted from Statistics Canada, name of product, reference date. This does not constitute an endorsement by Statistics Canada of this product.

## SWOT Level 2 at PO.DAAC

SWOT's data are produced by NASA, CNES, the Canadian Space Agency, and the UK Space Agency, and distributed through NASA's Physical Oceanography Distributed Active Archive Center (PO.DAAC).

SWOT 2025. "SWOT Level 2 KaRIn Low Rate Sea Surface Height Data Product." Version D. *NASA Physical Oceanography Distributed Active Archive Center*. <https://doi.org/10.5067/SWOT-SSH-D>.

The terms at <https://www.earthdata.nasa.gov/earth-observation-data/data-use-policy> read, in part:

> Unless the content is marked with a use restriction or license, data provided from a NASA-led mission are licensed as Creative Commons Zero (CC0). While there are no restrictions on the use of these data, data users are very strongly urged to cite the data used in their work products.

## USGS Water Data API

The data are produced by the U.S. Geological Survey (USGS), whose provisional data statement at <https://waterdata.usgs.gov/provisional-data-statement/> opens: "This information is preliminary or provisional and is subject to revision."

United States Geological Survey 1994. "USGS Water Data for the Nation." <https://doi.org/10.5066/F7P55KJN>.

Credit: U.S. Geological Survey.

The terms at <https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits> read, in part:

> USGS-authored or produced data and information are considered to be in the U.S. Public Domain.

> When using information from USGS information products, publications, or websites, we ask that proper credit be given.

## MIT License

The MIT License covers the code, the site, the tables the package computes, and the code and the icons the site's bundle carries from each package `licenses.toml` lists under it, each under its own copyright line. Each copy or substantial portion of the code keeps its copyright notice and the permission notice in `LICENSE.md`.

MIT License

Copyright (c) 2026 Kaylee Faherty, Emma Morse, and James Parkington

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

- `@dagrejs/dagre`: Copyright (c) 2012-2014 Chris Pettitt
- `@floating-ui/core`, `@floating-ui/dom`, `@floating-ui/utils`: Copyright (c) 2021-present Floating UI contributors
- `@vue/reactivity`, `@vue/runtime-core`, `@vue/runtime-dom`, `@vue/shared`: Copyright (c) 2018-present, Yuxi (Evan) You
- `@vueuse/core`, `@vueuse/integrations`, `@vueuse/shared`: Copyright (c) 2019-PRESENT Anthony Fu<https://github.com/antfu>
- `@zag-js/anatomy`, `@zag-js/collection`, `@zag-js/core`, `@zag-js/dismissable`, `@zag-js/dom-query`, `@zag-js/focus-visible`, `@zag-js/interact-outside`, `@zag-js/live-region`, `@zag-js/meter`, `@zag-js/pagination`, `@zag-js/popper`, `@zag-js/radio-group`, `@zag-js/select`, `@zag-js/switch`, `@zag-js/types`, `@zag-js/utils`, `@zag-js/vue`: Copyright (c) 2021 Chakra UI
- `culori`: Copyright (c) 2018 Dan Burzo
- `culori`: Copyright (c) 2021 Björn Ottosson
- `focus-trap`: Copyright (c) 2015-2016 David Clark
- `katex`: Copyright (c) 2013-2020 Khan Academy and other contributors
- `mark.js`: Copyright (c) 2014–2018 Julian Kühnel
- `minisearch`: Copyright 2022 Luca Ongaro
- `tabbable`: Copyright (c) 2015 David Clark
- `tailwind-variants`: Copyright (c) 2020 Tailwid Variants
- `tailwindcss`: Copyright (c) Tailwind Labs, Inc.
- `vitepress`: Copyright (c) 2019-present, Yuxi (Evan) You
- `vitepress`: Copyright (c) 2013-present Cole Bemis

## SIL Open Font License 1.1

The SIL Open Font License 1.1 covers the faces the package draws the site's preview cards and its title from, the web fonts the site bundles from each family's Fontsource package, and the math faces the site bundles from `katex`. Each copy of a font carries its family's copyright line and this license, as a file beside it or in the font's metadata. One text may cover several families where each family's copyright line stays. A modified font takes no Reserved Font Name its family declares.

Copyright 2020 The JetBrains Mono Project Authors (https://github.com/JetBrains/JetBrainsMono)

Copyright 2017 The Literata Project Authors (https://github.com/googlefonts/literata)

Copyright 2023 The Young Serif Project Authors (https://github.com/noirblancrouge/YoungSerif)

```text
This Font Software is licensed under the SIL Open Font License, Version 1.1.
This license is copied below, and is also available with a FAQ at:
https://openfontlicense.org


-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded, 
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
```

- `katex`: Copyright (c) 2009-2010, Design Science, Inc. (<www.mathjax.org>) Copyright (c) 2014-2018 Khan Academy (<www.khanacademy.org>), with Reserved Font Names KaTeX_AMS, KaTeX_Caligraphic, KaTeX_Fraktur, KaTeX_Main, KaTeX_Math, KaTeX_SansSerif, KaTeX_Script, KaTeX_Size1, KaTeX_Size2, KaTeX_Size3, KaTeX_Size4, KaTeX_Typewriter.

## Open Database License 1.0

The Open Database License 1.0, <https://opendatacommons.org/licenses/odbl/1-0/>, covers the cut of the OpenStreetMap coastline each release carries and each sample's distance to the coast in the example pass. A copy publicly conveyed names this license or its address and keeps every notice (§4.2). A derivative database stays under this license (§4.4), and public use of one or of a work produced from it offers a free machine-readable copy of it, or of the method making it (§4.6).

## Creative Commons Attribution 4.0 International

The Creative Commons Attribution 4.0 International, <https://creativecommons.org/licenses/by/4.0/>, covers the steps of depth and height traced from GMRT beneath the front page's network. A copy credits the creator, keeps the notices, names this license or its address, and states any change (§3(a)).

## ISC License

The ISC License covers the code and the icons the site's bundle carries from each package `licenses.toml` lists under it. Each copy keeps the copyright notice and the permission notice in this text, which also sets the MIT terms `d3-geo` keeps for GeographicLib.

Copyright 2010-2024 Mike Bostock

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.

This license applies to GeographicLib, versions 1.12 and later.

Copyright 2008-2012 Charles Karney

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.  IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

- `d3-array`: Copyright 2010-2023 Mike Bostock
- `d3-geo`: Copyright 2010-2024 Mike Bostock Copyright 2008-2012 Charles Karney
- `d3-random`: Copyright 2010-2021 Mike Bostock
- `vitepress`: Copyright (c) 2026 Lucide Icons and Contributors

## BSD 3-Clause License

The BSD 3-Clause License covers the code the site's bundle carries from each package `licenses.toml` lists under it. A copy in binary form reproduces the copyright notice, the conditions, and the disclaimer in its documentation, and no name of an author endorses a product without written permission.

Copyright 2010-2021 Mike Bostock
Copyright 2001 Robert Penner
All rights reserved.

Redistribution and use in source and binary forms, with or without modification,
are permitted provided that the following conditions are met:

* Redistributions of source code must retain the above copyright notice, this
  list of conditions and the following disclaimer.

* Redistributions in binary form must reproduce the above copyright notice,
  this list of conditions and the following disclaimer in the documentation
  and/or other materials provided with the distribution.

* Neither the name of the author nor the names of contributors may be used to
  endorse or promote products derived from this software without specific prior
  written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE LIABLE FOR
ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON
ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

- `d3-ease`: Copyright 2010-2021 Mike Bostock Copyright 2001 Robert Penner

## Creative Commons Zero 1.0 Universal

The Creative Commons Zero 1.0 Universal, <https://creativecommons.org/publicdomain/zero/1.0/>, covers the glyphs the front page draws from the package `licenses.toml` lists under it. A copy keeps no notice, as the dedication waives every right it can.

- `@iconify-json/simple-icons`
