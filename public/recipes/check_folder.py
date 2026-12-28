import mofsift as ms

ms.example_cifs("cifs")  # leave this line out and use your own folder
run = ms.screen("cifs/", workdir="work", descriptors=["composition"])

for row in run.excluded.itertuples():
    print(f"{row.name}: {row.reason}")
print(f"{len(run.selected)} of {len(run.table)} passed")
run.export("results/")
