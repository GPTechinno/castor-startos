# Updating the upstream version

Castor is built from source via the `castor/` git submodule (see `.gitmodules`): the submodule
commit is the version pin. A second pin is the hintsfile, downloaded at run time.

## Determining the upstream version

- **castor** (`getfloresta/castor`, https://github.com/getfloresta/castor)

  ```bash
  git -C castor fetch --tags origin
  git -C castor log --oneline -1 origin/main
  gh release view -R getfloresta/castor --json tagName -q .tagName
  ```

  Compare against the commit checked out in the submodule:

  ```bash
  git -C castor describe --tags HEAD
  ```

- **hintsfile** (`https://hints.lab.vinteum.org/bridge_hints_mainnet`): compare its
  `Last-Modified` and stop height (bytes 8 to 11, little-endian, after the `BRLFCT01` magic) with
  the pin in `startos/utils.ts`:

  ```bash
  curl -sI https://hints.lab.vinteum.org/bridge_hints_mainnet | grep -i last-modified
  curl -s -r 8-11 https://hints.lab.vinteum.org/bridge_hints_mainnet | od -An -tu4
  ```

## Applying the bump

- **castor**: advance the submodule and stage the gitlink.

  ```bash
  git -C castor checkout <tag or commit>
  git add castor
  ```

  The package version in `startos/versions/current.ts` follows `git -C castor describe --tags`:
  a tag `vX.Y.Z` is `X.Y.Z:0`, and a commit N commits after it (`vX.Y.Z-N-g<hash>`) is
  `X.Y.Z.N:0`, which sorts after `X.Y.Z` and before the next tag. Name the commit in the release
  notes.

- **Carried patches**: check each patch's **Retire when** in [patches/README.md](patches/README.md)
  and delete the ones upstream has absorbed. The Dockerfile applies the rest with
  `patch -p1 --fuzz=0`, so a patch whose context moved fails the build: re-derive it against the
  new commit, never loosen `--fuzz`.

- **hintsfile**: a new file means a new forest. Update `hintsSha256` and `hintsStopHeight` in
  `startos/utils.ts` together (`sha256sum` of the downloaded file, and the stop height read
  above). Existing installs keep the forest they built from the old file, so a new hintsfile
  needs a migration in `startos/versions/` that clears `forestBuilt` and deletes `castor/` and
  `hints` on the `main` volume.
