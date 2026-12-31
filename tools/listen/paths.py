"""Where the sound lies. Set CLARA_SOUND (what is made here) and CLARA_SOURCES (the downloaded sources, see README.md)."""
import os
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('CLARA_SOUND', os.path.expanduser('~/clara-sound'))
SOURCES = os.environ.get('CLARA_SOURCES', ROOT + '/sources')
