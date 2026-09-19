(command) @command

(file_redirect [">" ">>" "&>" "&>>" ">|"] . destination: (_) @redirect)

(heredoc_body) @body

(herestring_redirect (_) @body .)
