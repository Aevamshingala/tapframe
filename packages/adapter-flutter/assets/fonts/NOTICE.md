# Roboto (third-party font)

`Roboto-Regular.ttf` is Roboto version 2.137 (2017) by Google.

Copyright 2011 Google Inc. All Rights Reserved.

Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file except in compliance with the License. You may obtain a copy of the License in `LICENSE.txt` next to this file or at http://www.apache.org/licenses/LICENSE-2.0.

Unless required by applicable law or agreed to in writing, software distributed under the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the License for the specific language governing permissions and limitations under the License.

"Roboto" is a trademark of Google.

- Source: the Flutter 3.50.1 SDK, `engine/src/flutter/txt/third_party/fonts/Roboto-Regular.ttf` (the font file's own name table states the copyright and licence above). The file is unmodified.
- SHA-256: `79e851404657dac2106b3d22ad256d47824a9a5765458edb72c9102a45816d95` (171,676 bytes)
- Why it ships: Flutter before 3.47 fetches its Roboto fallback from `fonts.gstatic.com`, which the Tapframe runtime blocks, so no text renders. The Flutter adapter adds this file as the app's `Roboto` font family in the build copy (DECISIONS M2.1-c). It is never fetched from Google.
- Only Latin text was tested with it. Non-Latin scripts and emoji may still have no font (Flutter fetches its Noto fallbacks from Google, which the runtime blocks); see the spec, Spike 2 › Result.
