"use client";

import { useState } from "react";
import { useActionState } from "react";
import { suggestBuilding } from "@/app/suggest-building/actions";
import { OsmSuggestField } from "@/components/osm-suggest-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { SelectedOsmPlace } from "@/lib/osm/place";

export function SuggestForm() {
  const [state, action, pending] = useActionState(suggestBuilding, { error: "" });
  const [lookup, setLookup] = useState("");
  const [name, setName] = useState("");
  const [nameTh, setNameTh] = useState("");
  const [address, setAddress] = useState("");
  const [district, setDistrict] = useState("");
  const [picked, setPicked] = useState("");

  function fillFromPlace(place: SelectedOsmPlace) {
    setName(place.name);
    setNameTh(place.nameTh ?? "");
    setAddress(place.address ?? "");
    setDistrict(place.district ?? "");
    setPicked(place.name);
  }

  return (
    <form action={action} className="mt-6 grid gap-4">
      <OsmSuggestField
        id="suggest-osm-search"
        label="Find it on OpenStreetMap"
        placeholder="Start typing a building name"
        value={lookup}
        onValueChange={setLookup}
        onPlaceSelected={fillFromPlace}
      />
      {picked ? (
        <p className="text-sm text-muted-foreground" role="status">
          {picked} was saved to the directory. The fields below were filled from OpenStreetMap. Add a note if you
          still want to send it for review.
        </p>
      ) : null}
      <div className="grid gap-1.5">
        <Label htmlFor="suggest-name">Building name</Label>
        <Input
          id="suggest-name"
          name="name"
          required
          maxLength={180}
          className="h-10"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="suggest-name-th">Thai name, if you know it</Label>
        <Input
          id="suggest-name-th"
          name="name_th"
          maxLength={180}
          className="h-10"
          value={nameTh}
          onChange={(event) => setNameTh(event.target.value)}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="suggest-address">Address</Label>
        <Input
          id="suggest-address"
          name="address"
          maxLength={180}
          className="h-10"
          value={address}
          onChange={(event) => setAddress(event.target.value)}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="suggest-district">District</Label>
        <Input
          id="suggest-district"
          name="district"
          maxLength={80}
          className="h-10"
          value={district}
          onChange={(event) => setDistrict(event.target.value)}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="suggest-notes">Note for the reviewer</Label>
        <Textarea id="suggest-notes" name="notes" maxLength={500} className="min-h-24" />
      </div>
      {state.error ? (
        <p className="text-sm text-destructive" role="alert">
          {state.error}
        </p>
      ) : null}
      <Button type="submit" className="h-10 w-fit" disabled={pending}>
        {pending ? "Sending…" : "Submit suggestion"}
      </Button>
    </form>
  );
}
