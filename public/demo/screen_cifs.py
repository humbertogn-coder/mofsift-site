import mofsift as ms

ms.example_cifs("cifs")  # four small structures that ship with mofsift
run = ms.screen("cifs/", workdir="work", descriptors=["composition"])

print(run.table[["id", "formula", "qc_pass"]])
print(run.summary())
run.export("results/")
