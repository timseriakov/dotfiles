function omb --wraps omb --description 'Run Oh My Blood with the OMP OmniRoute key'
    if not set -q OMNIROUTE_API_KEY; and set -q OMNIROUTE_OMP_API_KEY
        set -fx OMNIROUTE_API_KEY $OMNIROUTE_OMP_API_KEY
    end
    command omb $argv
end
