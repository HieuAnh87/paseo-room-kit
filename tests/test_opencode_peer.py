from __future__ import annotations

import json
import os
import pathlib
import subprocess
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class OpenCodePeerLauncherTest(unittest.TestCase):
    def test_provider_uses_native_opencode_adapter(self):
        source = (ROOT / "config/paseo/config.json.tmpl").read_text()
        source = source.replace("{{HOME}}", "/portable-home").replace("{{ANTIGRAVITY_ACP_BINARY}}", "/portable-acp")
        provider = json.loads(source)["agents"]["providers"]["opencode-peer"]
        self.assertEqual(provider["extends"], "opencode")
        self.assertEqual(provider["paseoTools"], {"enabled": False})

    def test_native_serve_args_and_paseo_bridge_overlay_survive(self):
        with tempfile.TemporaryDirectory() as directory:
            home = pathlib.Path(directory)
            config = home / '.config/opencode/paseo-peer.json'
            config.parent.mkdir(parents=True)
            config.write_text((ROOT / 'config/opencode/paseo-peer.json').read_text())
            executable = home / 'fake-opencode'
            executable.write_text('#!/usr/bin/env python3\nimport json,os,sys\nprint(json.dumps({"args":sys.argv[1:],"config":os.environ["OPENCODE_CONFIG"],"overlay":os.environ.get("OPENCODE_CONFIG_CONTENT"),"role":os.environ["PASEO_ROOM_ROLE"]}))\n')
            executable.chmod(0o755)
            env = {**os.environ, 'HOME': str(home), 'OPENCODE_BIN': str(executable),
                   'OPENCODE_CONFIG_CONTENT': '{"plugins":["file:///paseo-bridge"]}'}
            for args, expected in [(['serve', '--port', '12345'], ['serve', '--port', '12345'])]:
                with self.subTest(args=args):
                    result = subprocess.run(['bash', str(ROOT / 'bin/opencode-paseo-room'), 'peer', *args],
                                            env=env, capture_output=True, text=True, check=True)
                    actual = json.loads(result.stdout)
                    self.assertEqual(actual['args'], expected)
                    self.assertEqual(actual['overlay'], env['OPENCODE_CONFIG_CONTENT'])
                    self.assertEqual(actual['config'], str(config))
                    self.assertEqual(actual['role'], 'peer')

    def test_missing_subcommand_cannot_attach_an_unscoped_service(self):
        with tempfile.TemporaryDirectory() as directory:
            home = pathlib.Path(directory)
            config = home / '.config/opencode/paseo-peer.json'
            config.parent.mkdir(parents=True)
            config.write_text('{}')
            result = subprocess.run(['bash', str(ROOT / 'bin/opencode-paseo-room'), 'peer'],
                                    env={**os.environ, 'HOME': directory, 'OPENCODE_BIN': '/usr/bin/true'},
                                    capture_output=True, text=True)
            self.assertEqual(result.returncode, 2)
            self.assertIn('requires a subcommand', result.stderr)

    def test_missing_role_config_fails_before_provider_launch(self):
        with tempfile.TemporaryDirectory() as directory:
            result = subprocess.run(['bash', str(ROOT / 'bin/opencode-paseo-room'), 'peer', 'serve'],
                                    env={**os.environ, 'HOME': directory, 'OPENCODE_BIN': '/usr/bin/true'},
                                    capture_output=True, text=True)
            self.assertEqual(result.returncode, 2)
            self.assertIn('missing OpenCode room config', result.stderr)


if __name__ == '__main__':
    unittest.main()
