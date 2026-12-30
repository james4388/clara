#!/bin/bash
# Brings a copy of Clara on a Mac up to date and keeps the Team chosen in Xcode.
# Xcode writes that choice into the project file, where it stops git from pulling a newer one. So it moves to
# ios/Mine.xcconfig, which git leaves alone. After that a plain `git pull` is enough.
# Run from inside the copy: git fetch && git show origin/main:tools/mac-update.sh | bash
main() {
  set -eu
  cd "$(git rev-parse --show-toplevel)"
  project=ios/Clara.xcodeproj/project.pbxproj mine=ios/Mine.xcconfig
  setting() { sed -nE "s/.*[^A-Z_]$1 = \"?([A-Za-z0-9.-]+)\"?;.*/\1/p" "$project" | tail -n 1; }
  git fetch -q origin main
  kept=
  if ! git diff --quiet HEAD -- "$project"; then
    team=$(setting DEVELOPMENT_TEAM) id=$(setting PRODUCT_BUNDLE_IDENTIFIER)
    if [ -z "$id" ] && [ -f "$mine" ]; then id=$(sed -n 's/^PRODUCT_BUNDLE_IDENTIFIER = //p' "$mine"); fi
    if [ -n "$team" ]; then
      { echo "// Written by tools/mac-update.sh. Only on this Mac."; echo "DEVELOPMENT_TEAM = $team"
        # Another identifier would be another app on the iPad, without the songs.
        if [ -n "$id" ] && [ "$id" != com.james4388.clara ]; then echo "PRODUCT_BUNDLE_IDENTIFIER = $id"; fi; } > "$mine"
      echo "Your Team ($team) is kept."
    else
      echo "No Team was found in the project. Choose it once more in Xcode, under Signing & Capabilities."
    fi
    kept=$(git rev-parse --git-dir)/project-before-update.pbxproj
    cp "$project" "$kept"
    git checkout -q HEAD -- "$project"
  fi
  if ! git merge -q --ff-only origin/main; then
    if [ -n "$kept" ]; then cp "$kept" "$project"; fi
    echo "The update did not go in, and your copy is as it was. The lines above say why."
    exit 1
  fi
  echo "Clara $(sed -nE 's/.*"version": "([0-9.]+)".*/\1/p' package.json) is ready. Open ios/Clara.xcodeproj in Xcode and press Run."
}
main "$@"
exit
