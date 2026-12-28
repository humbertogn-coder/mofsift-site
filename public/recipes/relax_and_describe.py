import mofsift as ms

ms.example_cifs("cifs")
run = ms.screen("cifs/", workdir="work_relaxed", relax="chgnet", descriptors=["zeo", "xtb"])

columns = ["name", "descriptor_structure", "relax_volume_change", "lcd", "pld", "xtb_gap_closed_shell"]
print(run.table[columns])
print(run.summary())
run.export("results_relaxed/")
