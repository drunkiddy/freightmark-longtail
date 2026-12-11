# Evidence

- test-results.txt: output of the dependency-free test suite.
- live-receipt.json: a real public receipt validated via the deployed API. It is not identified as a freight payment. Recipient and signature are public chain data, and the observation was provided by CoinGecko.
- frame-1.png through frame-5.png: annotated walkthrough cards generated from the same reconciliation code and the verified receipt. These are not raw browser screenshots.
- Freightmark-demo.mp4 is distributed separately. To regenerate cards using Node and a fresh verified receipt, run node scripts/make-walkthrough.mjs evidence evidence/live-receipt.json, then render the SVG files with Inkscape and encode with FFmpeg.
