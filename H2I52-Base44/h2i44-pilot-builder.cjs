'use strict';
// H2I.44: use the pinned original Signal Desktop source root.
// Preserve original source build file list (Signal UI, native SQL and media).
// Build an unsigned *unpacked* Windows directory; NEVER publish as Signal.
// Signal Desktop upstream is AGPL-3.0-only; modified source must be provided.
const upstream=require('./package.json').build;
if(!upstream || !upstream.win || !Array.isArray(upstream.files)){
  throw new Error('H2I44_ORIGINAL_SIGNAL_BUILD_CONFIG_REQUIRED');
}
const {
  signtoolOptions: _noOfficialSigning,
  signExts: _noOfficialSignedDlls,
  icon: _noOfficialSignalIcon,
  publish: _noOfficialUpdates,
  target: _noInstallerTarget,
  ...ordinaryWin
}=upstream.win;
void _noOfficialSigning;
void _noOfficialSignedDlls;
void _noOfficialSignalIcon;
void _noOfficialUpdates;
void _noInstallerTarget;
module.exports={
  ...upstream,
  appId:'org.qingyun.signal-link-pilot.local',
  productName:'Qingyun Signal Link Pilot',
  directories:{...(upstream.directories||{}),output:'qingyun-pilot-output'},
  win:{
    ...ordinaryWin,
    executableName:'QingyunSignalPilot',
    signAndEditExecutable:false,
    forceCodeSigning:false,
    target:undefined,
    artifactName:'Qingyun-Signal-LocalPilot-${arch}-${version}.${ext}',
  },
  // Do not register original Signal's protocol handler or update URLs.
  protocols:undefined,
  nsis:undefined,
  publish:undefined,
  afterSign:undefined,
  artifactBuildCompleted:undefined,
  afterAllArtifactBuild:undefined,
  extraMetadata:{
    ...upstream.extraMetadata,
    productName:'Qingyun Signal Link Pilot',
    environment:'production',
  },
};
