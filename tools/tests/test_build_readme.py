"""Regression tests for tools/build_readme.py path rebasing and preview verification."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))

import build_readme  # noqa: E402


class BuildReadmePathRebaseTest(unittest.TestCase):
    def test_rebase_docs_paths_rewrites_src_href_and_picture_srcset(self) -> None:
        sample = (
            '<picture>'
            '<source media="(prefers-color-scheme: dark)" srcset="docs/assets/coldcoffee-v55-workbench-dark.png">'
            '<source media="(prefers-color-scheme: light)" srcset="docs/assets/coldcoffee-v55-workbench-light.png 1x, docs/assets/coldcoffee-v55-workbench-light.png 2x">'
            '<img src="docs/assets/coldcoffee-v55-workbench-dark.png" alt="Workbench">'
            '</picture>'
            '<a href="docs/KERNEL-V5.md">Kernel</a>'
            '<img src="https://example.com/docs/external.png" srcset="https://example.com/docs/external.png 1x">'
        )

        published = build_readme.rebase_docs_paths(sample, "")
        self.assertIn('srcset="assets/coldcoffee-v55-workbench-dark.png"', published)
        self.assertIn(
            'srcset="assets/coldcoffee-v55-workbench-light.png 1x, assets/coldcoffee-v55-workbench-light.png 2x"',
            published,
        )
        self.assertIn('src="assets/coldcoffee-v55-workbench-dark.png"', published)
        self.assertIn('href="KERNEL-V5.md"', published)
        self.assertNotIn('srcset="docs/', published)
        self.assertIn('src="https://example.com/docs/external.png"', published)
        self.assertIn('srcset="https://example.com/docs/external.png 1x"', published)

        preview = build_readme.rebase_docs_paths(sample, "/docs/")
        self.assertIn('srcset="/docs/assets/coldcoffee-v55-workbench-dark.png"', preview)
        self.assertIn(
            'srcset="/docs/assets/coldcoffee-v55-workbench-light.png 1x, /docs/assets/coldcoffee-v55-workbench-light.png 2x"',
            preview,
        )
        self.assertIn('src="/docs/assets/coldcoffee-v55-workbench-dark.png"', preview)
        self.assertIn('href="/docs/KERNEL-V5.md"', preview)

    def test_readme_previews_match_current_source(self) -> None:
        build_readme.generate(ROOT, check=True)

    def test_v60_dual_theme_picture_assets_exist_and_are_rebased(self) -> None:
        assets = (
            "coldcoffee-v60-workbench-dark.png",
            "coldcoffee-v60-workbench-light.png",
            "coldcoffee-v60-cockpit-dark.png",
            "coldcoffee-v60-cockpit-light.png",
        )
        readme_zh = (ROOT / "README.md").read_text(encoding="utf-8")
        readme_en = (ROOT / "README_EN.md").read_text(encoding="utf-8")
        index_html = (ROOT / "docs/index.html").read_text(encoding="utf-8")
        preview_html = (ROOT / "docs/readme-preview.html").read_text(encoding="utf-8")

        for name in assets:
            asset_path = ROOT / "docs/assets" / name
            self.assertTrue(asset_path.is_file(), f"Missing showcase asset: {asset_path}")
            self.assertGreater(asset_path.stat().st_size, 1024)
            self.assertLessEqual(asset_path.stat().st_size, 921600)
            self.assertIn(f'srcset="docs/assets/{name}"', readme_zh)
            self.assertIn(f'srcset="docs/assets/{name}"', readme_en)
            self.assertIn(f'srcset="assets/{name}"', index_html)
            self.assertNotIn(f'srcset="docs/assets/{name}"', index_html)
            self.assertIn(f'srcset="/docs/assets/{name}"', preview_html)


if __name__ == "__main__":
    unittest.main()
