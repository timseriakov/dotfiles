function open --wraps=/usr/bin/open
        if test (count $argv) -eq 1; and string match -riq '^[^-].*\.html?$' -- "$argv[1]"; and test -f "$argv[1]"
                set -l browser (/usr/bin/osascript -l JavaScript -e 'ObjC.import("AppKit"); ObjC.unwrap($.NSWorkspace.sharedWorkspace.URLForApplicationToOpenURL($.NSURL.URLWithString("https://example.org")).path)')
                if test -d "$browser"
                        /usr/bin/open -a "$browser" "$argv[1]"
                        return $status
                end
        end
        /usr/bin/open $argv
end
