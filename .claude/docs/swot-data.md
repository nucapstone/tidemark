# Working With SWOT Data

This reference condenses the parts of AVISO's [DUACS Level-3 SWOT KaRIn User Handbook](https://www.aviso.altimetry.fr/fileadmin/documents/data/tools/handbook_duacs_SWOT_L3.pdf) (*SALP-MU-P-EA-23629-CLS, Issue 3.2, product version 3.0*) that bear on comparing SWOT with a coastal gauge, so every teammate and every agent reads the variables, the corrections, and the quality flags the same way. It is read before any work that filters, corrects, or recombines a SWOT height, and before any prose that describes the Level 3 product a study read. Each statement names the handbook section or table it summarizes, and the few that rest on another source, such as JPL's Level 2 product description or the samples table's columns in `src/tidemark/sources/swot/frames.py`, say so.

*Tidemark* reads the Level 2 Expert and Unsmoothed files beside the Level 3 Unsmoothed product, and **[The Satellite Passes](https://tidemark.fyi/data/swot)** at `docs/pages/data/swot.md` sets out which files, which passes, and which columns. This file covers the Level 3 product AVISO builds from the same Level 2 low rate product, in its Version C baselines up to cycle 32, pass 223, and in Version D after it, because *Tidemark* fetches its Unsmoothed file, because the Severn Estuary studies the method draws on read it, and because the handbook's editing names the variables a coastal selection reads.

## Two Levels of One Measurement

| **Level** | **Product** | **What It Reports** |
|---|---|---|
| Level 2 | `SWOT_L2_LR_SSH`, from PO.DAAC, whose Expert and Unsmoothed files *Tidemark* fetches | *Heights above the ellipsoid, with each correction and a quality flag per height as variables of their own, as `docs/pages/data/swot.md` sets out* |
| Level 3 | `SWOT_L3_LR_SSH`, from AVISO, built from Level 2 (*§2.1*), whose Unsmoothed file *Tidemark* fetches | *A sea surface height anomaly with the corrections applied, calibrated against the nadir altimeters, edited to one quality value per pixel, and offered denoised as a separate variable* |

The handbook lists what Level 3 adds over Level 2 as research-grade upgrades, a multi-mission calibration consistent with the other altimeters, an experimental noise mitigation for the anomaly's derivatives, a ready-made editing procedure with KaRIn and the nadir altimeter blended into one image, and optional layers that can be blended with Level 2 fields (*§1*).

## The Four Product Lines

| **File** | **Grid** | **Holds** |
|---|---|---|
| Basic | 2 km | *The anomalies and the mean dynamic topography alone* |
| Expert | 2 km | *Adds `sigma0`, the mean sea surface, and the absolute and anomalous geostrophic currents, with the algorithms, corrections, and external models as separate layers* |
| Technical | 2 km | *Additional parameters and alternatives to the Expert solution, such as the load tide, the GOT5.6 tide, two further internal tide models, rain rates, and the low-frequency calibration (Table 6)* |
| Unsmoothed | 250 m | *The anomaly, the mean sea surface, the mean dynamic topography, and the geostrophic currents on KaRIn's native grid, with a quality flag and the corrections as separate layers, beside sea-ice and rain fields of its own* |

The nadir altimeter's measurements are blended in only in Basic and Expert (*§2*). Basic carries none of the corrections as a variable (*Table 5*), so a comparison that adds a correction back reads Expert or Unsmoothed. The handbook notes that a narrow estuary or its far end may be left unresolved by the land-sea mask, particularly the 2 km one (*§4.6.1.3*). The calibration applied to the 250 m product is interpolated from the 2 km solution (*§2.4, §2.8.2*).

## The Level 2 Baseline Underneath

Version 3.0 reads a different Level 2 baseline in each period, per Table 1 (*§2.3*):

| **Level 2 Baseline** | **Period in Table 1** |
|---|---|
| `PGC0` | *Before 2024-01-10* |
| `PIC0` | *From 2024-01-10 to 2024-10-15, the end of the period falling at cycle 22, pass 408* |
| `PIC2` | *From 2024-10-15 to 2025-05-06, the end of the period falling at cycle 32, pass 223* |
| `PID0` | *After that* |

Each cycle and pass in Table 1 falls at the end of its period, a reading computed from the 21-day orbit's timing rather than stated in the table, and §5.15, written for the Unsmoothed product, confirms that the Level 2 data is `PGC0`, `PIC0`, or `PIC2` until cycle 32, pass 223, and `PID0` from then on, and that the switch changes `cross_track_distance` from a theoretical distance to the true one. Each baseline is a composite release identifier, the `crid` the samples table keeps, whose third character is the major release version according to JPL's [SWOT Science Data Products User Handbook](https://archive.podaac.earthdata.nasa.gov/podaac-ops-cumulus-docs/web-misc/swot_mission_docs/D-109532_SWOT_UserHandbook_RevA_20250311_sig-final.pdf), so a Level 3 height before that switch rests on Version C, whereas *Tidemark* keeps the Version D file of every Level 2 pass.

## The Standards

Table 1 (*§2.3*) names the standard version 3.0 uses for each term:

| **Term** | **Standard in Version 3.0** |
|---|---|
| Orbit | *POE-F* |
| Ionosphere | *The GIM model computed from vertical total electron content maps, rescaled to the orbit's altitude with IRI95* |
| Wet troposphere | *A model computed from ECMWF Gaussian grids* |
| Dry troposphere | *A model computed from ECMWF Gaussian grids, with the new S1 and S2 atmospheric tides applied* |
| Sea state bias | *The nonparametric AltiKa GDR-F solution, with the corrected MFWAM wave height field* |
| Mean sea surface | *CNES_CLS_2025, a beta version* |
| Mean dynamic topography | *CNES_CLS_2022 with a -5 cm offset, whereas the Expert file's header in §6.1 names it HYBRID-CNES-CLS22-CMEMS2020* |
| Dynamic atmospheric correction | *The operational DAC, a high-frequency model forced by ECMWF pressure and wind with S1 and S2 excluded, combined with a low-frequency inverse barometer* |
| Ocean tide | *FES2022 from its unstructured grid where available, completed with its Cartesian grid* |
| Internal tide | *HRET22, a blend of HRET14 and HRET8.1 resolving M2, K1, S2, O1, and N2* |
| Pole tide | *Desai et al. 2015 and the mean pole location* |
| Solid Earth tide | *The elastic response to the tidal potential* |
| Loading tide | *FES2022* |

- The wet troposphere comes from a weather model (*Table 1*), and the editing reads the Level 2 flag `ssha_karin_2_qual` (*§2.5*), which [JPL D-56407](https://archive.podaac.earthdata.nasa.gov/podaac-ops-cumulus-docs/web-misc/swot_mission_docs/pdd/D-56407_SWOT_Product_Description_L2_LR_SSH_20250224a_RevC_clean_sig.pdf) defines as the flag of `ssha_karin_2`, the anomaly computed from `ssh_karin_2` rather than from the radiometer-corrected `ssh_karin`, so the pairing rests on that description rather than on the handbook
- `ocean_tide` is the geocentric tide, meaning the ocean tide and its load tide summed, long-period tides included (*Table 5*), and the Technical file's `loading_tide_fes` separates the load tide back out (*Table 6*)
- CNES_CLS_2025 is not optimized for coastal areas or polar regions (*§4.6.1.1*), and combining the unstructured FES2022 mesh with its extrapolated Cartesian grid in fjords and estuaries can create discontinuities and has not been validated everywhere (*§4.6.1.2*)

## Adding a Correction Back

The Expert file's `comment` attributes give the sign that undoes each correction and the sum that makes the absolute dynamic topography (*§6.1*), and §4.6.2.2.2, §4.6.3.2, §4.6.3.3, §4.6.3.4, and Table 6 give the alternatives.

| **To Get** | **Compute** |
|---|---|
| The anomaly with the ocean tide left in | `ssha_unfiltered + ocean_tide` |
| The anomaly with the atmosphere's response left in | `ssha_unfiltered + dac` |
| The anomaly with the internal tide left in | `ssha_unfiltered + internal_tide` |
| The anomaly without the Level 3 calibration | `ssha_unfiltered - calibration` |
| The absolute dynamic topography | `ssha_unfiltered + mdt` |
| The dynamic ocean tide alone | `ocean_tide - loading_tide_fes`, the second from the Technical file |
| The anomaly corrected by GOT5.6 instead of FES2022 | `ssha_unfiltered + ocean_tide - ocean_tide_got`, the last from the Technical file, per §4.6.3.2 |
| The anomaly corrected by ZHAO30yr or MIOST-IT24 instead of HRET22 | `ssha_unfiltered + internal_tide - internal_tide_zhao`, or `- internal_tide_miost`, the last from the Technical file |
| The mean sea surface at full resolution | `mss - mss_compression_correction`, the second from the Technical file |
| The anomaly against the DTU25 mean sea surface | `ssha_unfiltered + mss - mss_dtu`, Unsmoothed only, where §4.6.2.2.2 writes the sum with `ssha_filtered` and lets `ssha_unfiltered` and `ssha_unedited` take it the same way |

- Table 6 names the load tide `loading_tide_fes` and the GOT tide `ocean_tide_got`, whereas the text beside them writes `loading_tide_fes22` and `ocean_tide_got56`, so a reader takes each name from the file in hand
- Table 6 says `ocean_tide_got` includes the long-period non-equilibrium tides, whereas Table 5 says `ocean_tide` includes the equilibrium and non-equilibrium ones, so the GOT5.6 swap may leave the long-period equilibrium tide in the anomaly, a gap the handbook's wording leaves open rather than one it states, and §4.6.3.2 labels the result of that formula as corrected using the FES2022 model, where the text around it describes applying GOT instead of FES
- Neither Table 5 nor Table 6 lists a pole tide or a solid Earth tide variable, so no Level 3 file adds either back

## The Three Anomalies

| **Variable** | **Calibrated** | **Edited** | **Denoised** |
|---|---|---|---|
| `ssha_unedited` | Yes | *No, holding valid and invalid measurements alike* | No |
| `ssha_unfiltered` | Yes | *Yes, the equivalent of the sea level anomaly DUACS distributes for the nadir altimeters* | No |
| `ssha_filtered` | Yes | Yes | *Yes, by a U-Net trained on simulated North Atlantic data (§2.6)* |

*Tidemark* takes `ssha_unfiltered` wherever it reads a Level 3 anomaly, a choice resting on what the handbook states about the three. The file calls `ssha_filtered` experimental and warns that ocean features under 50 km in wavelength may be affected (*§6.1*), and the handbook tells anyone combining the anomaly with a different mean sea surface to work with the anomaly before denoising (*§4.6.1.5, repeating the v2.0 recommendation of §5.3*). The `internal_tide` comment and each alternative correction in §4.6.3.2 to §4.6.3.4 recommend `ssha_unfiltered` as well, and the v2.0.1 Unsmoothed notes, writing of the denoised anomaly on the ocean pixels of polar areas, warn that the network was designed and trained on the open ocean and must be used with care in degraded cases such as ice-covered areas and estuaries (*§4.5.3.4*), a warning the v3.0 notes do not repeat.

## The Quality Flag

The editing mainly applies the flags of the Level 2 input files, reading `ancillary_surface_classification_flag`, `ssha_karin_2_qual`, `ssh_karin_uncert`, `distance_to_coast`, `cross_track_distance`, an ice concentration and `rain_rate_rf` for the 2 km product, and two sea-ice probabilities for the Unsmoothed product (*§2.5*). The result is one `quality_flag` value per pixel rather than a set of bits, where 0 marks a valid pixel, 3 marks an eclipse transition segment that the edited anomalies keep (*§4.4.1.2, §4.5.2.2*), and every higher value names why a pixel was rejected, per Table 2 and the file's `flag_meanings` (*§6.1*):

| **Value** | **Name in `flag_meanings`** | **Meaning in Table 2** |
|---|---|---|
| 0 | `good` | *Valid data* |
| 3 | `eclipse` | *Eclipses, in whose transition segments the CalVal and Level 3 teams observed no degradation (§4.4.1.2)* |
| 5 | `local_outliers` | *Anomaly out of the local distribution* |
| 10 | `bad_quality_coast` | *Suspected coastal pixel* |
| 18 | `ocean_unsure` | *Unsure ocean pixel in polar areas, Unsmoothed only* |
| 19 | `ice_unsure` | *Unsure sea-ice pixel, Unsmoothed only* |
| 20 | `ice` | *Sea-ice pixel* |
| 25 | `rain` | *Rain cell, 2 km only (§4.6.1.3)* |
| 30 | `soft_outliers` | *Anomaly out of the expected statistical distribution* |
| 50 | `extremes` | *Abnormally high anomaly* |
| 70 | `mission_event` | *Pixel affected by a spacecraft event* |
| 100 | `bad_swath_extremities` | *Swath edge, since only 10 to 60 km from nadir counts as valid* |
| 101 | `not_on_sea` | *Pixel over land* |
| 102 | `no_data` | *No anomaly available* |

- The handbook recommends keeping only values 0 through 3 for most studies (*§2.5*)
- For an extreme event, it suggests applying only the flags above 25 to `ssha_unedited`, since value 25 rejected pixels under the storm on cycle 22, pass 216, which crossed Hurricane Milton's path, although the caption of Figure 55 in the same section shows only the flags above 30 applied (*§5.5*)
- In version 3.0, value 10 edits the pixels very close to the coastline that version 2.0.1 left unedited in the 2 km product (*§4.6.1.3*)

## Known Limits Near the Coast

The known limitations in §4.4.1.2, §4.6, and §5 that reach a coastal gauge comparison:

| **Limit** | **Handbook** | **Effect** |
|---|---|---|
| Land-sea mask | *§4.6.1.3, §5.1* | *Built from OpenStreetMap polygons, which may leave a narrow estuary or its far end unresolved, particularly at 2 km, and may classify a river or a small inland water body near the coast as sea, which a data selection flag then rejects* |
| Missing Level 2 data | *§4.4.1.2* | *An estuary with no anomaly in Level 2 cannot be retrieved in Level 3, which the version 2.0 notes call a known issue of the `PIC` and `PGC` baselines* |
| Passes parallel to the coast | *§5.13* | *The calibration is calculated only for fully defined cross-track lines and interpolated elsewhere, so a pass along the coast can take a locally degraded calibration, particularly in its bias* |
| Calibration absorbing signal | *§4.6.1.4, §4.6.2.2.4* | *The calibration also absorbs residuals of the tide and sea state bias corrections, and the low-frequency calibration in the Technical and Unsmoothed files absorbs fewer of them while correcting the satellite's systematic errors less well* |
| Calibration discontinuity | *§5.8* | *In cycle 32 between passes 110 and 111, which Figure 59 places in May 2025, where the files in the `reproc` directory, calibrated from the delayed-time nadir products, give way to those in the `forward` directory, calibrated from the near-real-time ones, whereas the text of §5.8 dates the end of the delayed-time products to May 2024* |
| Radiation upsets | *§5.10* | *Along-track lines on the passes the handbook lists, such as cycle 10, tracks 33 to 39, and cycle 22, tracks 218 to 221, a list it says may be incomplete* |
| High waves near nadir | *§5.12* | *Noise above 1 m near nadir, mainly when the significant wave height is high, which the denoising cannot remove, so the handbook advises editing such data before denoising* |

## Dates, Names, and Access

- Version 3.0 covers the 1-day orbit from cycle 474, track 3, to cycle 578, track 4 (*2023-03-28 to 2023-07-10*), and the 21-day orbit from cycle 1, track 149 (*2023-07-26 on*) (*Table 4*)
- Basic, Expert, and Technical files are produced daily, each day reprocessing and redistributing the most recent 21 days, so a file for a pass under three weeks old can still change, whereas Unsmoothed files are produced weekly, 21 to 28 days after the measurement (*§2.8*)
- A file is named `SWOT_L3_LR_SSH_<FileIdentifier>_<CCC>_<PPP>_<DateBegin>_<DateEnd>_v<Version>.nc`, where `<FileIdentifier>` is `Basic`, `Expert`, `Unsmoothed`, or `Expert_Technical`, and `<CCC>` and `<PPP>` are the cycle and pass on three digits (*§3.3*)
- The files are served over AVISO's FTP and SFTP under `/swot_products/l3_karin_nadir/l3_lr_ssh/` and its THREDDS server, both with AVISO+ credentials (*§7*)
- Table 5 gives `time` in seconds since 1950 and `cross_track_distance` in meters, whereas the Expert file's header in §6.1 gives seconds since 2000 and kilometers, so a reader takes the `units` attribute of the file in hand
- A publication using the product includes the acknowledgment §1 gives, which names the dataset's DOI, [Basic](https://doi.org/10.24400/527896/A01-2023.017), [Expert](https://doi.org/10.24400/527896/A01-2023.018), [Technical](https://doi.org/10.24400/527896/A01-2025.009), or [Unsmoothed](https://doi.org/10.24400/527896/A01-2024.003)

## The AVISO License

The [AVISO License](https://www.aviso.altimetry.fr/fileadmin/documents/data/License_Aviso.pdf), Issue 20, effective 2026-08-10, governs every Level 3 file, and its terms bind what the repository carries and what the site publishes.

| **Section** | **What It Says** | **What *Tidemark* Does** |
|---|---|---|
| §1c and §1d | *A Value-Added Product is modified from a product while keeping its source data structure, whereas a Derivative Work keeps no pixel or data structure of it* | *Adds to each Level 3 part what `AvisoSubset.added` names, each sample's distance to the coast, and removes what `AvisoSubset.dropped` names, so the part is the first, which a release carries, and reads the samples table as the second, which a fetch writes again from the parts and no release carries* |
| §2.1 | *Anyone may reproduce and share the product, and produce and share what is adapted from it, for any purpose, under §3* | *Uses the product for the analysis and publishes what is computed from it* |
| §3.2 | *The original, unmodified product is never shared through an operational platform meant for onward mass distribution, such as a web portal, a public API, or cloud data infrastructure, without CNES's written authorization, a condition that reaches the original files alone and never Adapted Material, whereas internal use, a backup, sharing with a defined set of collaborators on the project, and the figures and supplementary data of a publication stay free* | *Packs each Level 3 part, cut to the lines and the pixels within reach of a gauge and the variables the tables read beside `ssha_unedited`, and holding what `tidemark pack` adds, as a Value-Added Product into the `swot-l3-unsmoothed` tar each release carries, without the samples table. `AvisoSubset.unmodified` reads each tar back and `tidemark pack` fails on any part lacking those additions, and the project never commits a Level 3 value, a test fixture cut from a real file included, nor carries one on the site or in a workflow's cache* |
| §2.5 | *A share of the original product passes §3.2 on to its recipient unmodified* | *Quotes §3.2 unmodified in the section of the release's `NOTICE.md` crediting the Level 3 product* |
| §3.1 | *Sharing the product or anything adapted from it identifies AVISO as producer and CNES as licensor, cites the product's name and DOI, links the license, and says whether the material was modified* | *Cites the product on every page and figure that uses a Level 3 value through its entry in `src/tidemark/site/citations/tables/references.bib`, naming the Unsmoothed product, AVISO/DUACS, CNES, and the DOI, sets the license's link and the statement that the project modified the data once in the Credits section of the Data overview and in the README's credits, and sets in the release's `NOTICE.md`, above the section under the Level 3 tar's name, which sets the cut `AvisoSubset.credit` declares, a section crediting the product that names AVISO/DUACS and CNES, the citation the product's entry in `src/tidemark/site/citations/tables/references.bib` holds, which `mise run docs:cite -- --check` holds to the DOI resolver's for version 3, the license's address, and that statement, with §3.2 quoted beneath them* |
| §2.6 | *Nothing implies that CNES, AVISO, or a producer connects with, sponsors, or endorses the use* | *Names AVISO and CNES only as the producer, the licensor, and the publisher the product's DOI record names* |
| §7.3 | *A licensee's staff and students comply with the license, and distribution at scale keeps reasonable records of the product's usage, provided to CNES on request* | *Each teammate registers an AVISO+ account of their own and saves it through `mise run data:login:aviso`, and `mise run data:downloads` prints how many times GitHub has served the Level 3 tar each release carries, from the count GitHub keeps on each file* |

