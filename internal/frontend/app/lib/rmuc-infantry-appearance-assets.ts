// Gzip transfer files; SHA-256 describes the decoded GLB.
export const INFANTRY_APPEARANCE_ASSETS=[
  {
    "number": "03",
    "url": "/rmuc-robots/infantry-03-1b906550.glb.gz",
    "sha256": "1b90655033edd797cedf14067610f82de2b38610d9c468fd2a8461264b597af0",
    "bytes": 2200059
  },
  {
    "number": "04",
    "url": "/rmuc-robots/infantry-04-6847c220.glb.gz",
    "sha256": "6847c220c45ea779dc38b66aa3452ef0608c5d62089880a012e0b5366a77f699",
    "bytes": 2452538
  }
] as const;

export const ROBOT_APPEARANCE_ASSETS=[
  ...INFANTRY_APPEARANCE_ASSETS,
  {
    number:"common",
    url:"/rmuc-robots/common-faaca41b.glb.gz",
    sha256:"faaca41b0dd4b6f9b0879c73ff6531d81598a4e2144e8f1c63b13e49fe8f718a",
    bytes:47411,
  },
] as const;
