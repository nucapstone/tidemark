(command) @command

(file_redirect [">" ">>" "&>" "&>>" ">|"] . destination: (_) @redirect)

(heredoc_body) @body

(herestring_redirect (_) @body .)

[
  (c_style_for_statement)
  (case_statement)
  (command_substitution)
  (for_statement)
  (heredoc_redirect)
  (herestring_redirect)
  (if_statement)
  (pipeline)
  (process_substitution)
  (subshell)
  (while_statement)
] @shape

(file_redirect ["<" ">" ">>" "&>" "&>>" ">|"]) @shape

(command (variable_assignment) @shape)
